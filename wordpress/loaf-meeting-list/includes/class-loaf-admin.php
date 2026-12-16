<?php
/**
 * Admin screens: edit a configuration, manage configurations, import/export
 * and publish the PDF.
 *
 * @package Loaf
 */

if (! defined('ABSPATH')) {
    exit;
}

class Loaf_Admin
{
    private const SLUG = 'loaf-meeting-list';
    private ?array $fields = null;

    public function __construct()
    {
        add_action('admin_menu', array($this, 'menu'));
        add_action('admin_init', array($this, 'handle_post'));
        add_action('admin_enqueue_scripts', array($this, 'assets'));
        add_action('admin_notices', array($this, 'notices'));
    }

    public function menu(): void
    {
        $cap = current_user_can('manage_options') ? 'manage_options' : 'manage_bread';
        add_menu_page(__('Loaf Meeting Schedule', 'loaf'), __('Loaf Meeting Schedule', 'loaf'), $cap, self::SLUG, array($this, 'page'), 'dashicons-media-document', 81);
    }

    public function notices(): void
    {
        if (loaf_bread_is_active() && current_user_can('activate_plugins')) {
            echo '<div class="notice notice-warning"><p>' . esc_html__('The Bread plugin is still active, so it is answering the meeting list links. Deactivate Bread to let Loaf take over. Your settings are shared, nothing will be lost.', 'loaf') . '</p></div>';
        }
    }

    public function fields(): array
    {
        if ($this->fields === null) {
            $json = json_decode((string) file_get_contents(LOAF_DIR . 'assets/engine/fields.json'), true); // phpcs:ignore
            $this->fields = is_array($json) ? $json : array('tabs' => array(), 'templates' => array());
        }
        return $this->fields;
    }

    private function languages(): array
    {
        $json = json_decode((string) file_get_contents(LOAF_DIR . 'assets/engine/languages.json'), true); // phpcs:ignore
        return is_array($json) ? $json : array('en' => 'English');
    }

    private function current_id(): int
    {
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        $id = isset($_REQUEST['current-meeting-list']) ? intval($_REQUEST['current-meeting-list']) : 1;
        return ($id > 0 && Loaf_Settings::exists($id)) ? $id : 1;
    }

    private function url(int $id, array $args = array()): string
    {
        return add_query_arg(array_merge(array('page' => self::SLUG, 'current-meeting-list' => $id), $args), admin_url('admin.php'));
    }

    public function assets($hook): void
    {
        if (strpos((string) $hook, self::SLUG) === false) {
            return;
        }
        wp_enqueue_style('wp-color-picker');
        wp_enqueue_style('loaf-admin', LOAF_URL . 'assets/admin/admin.css', array(), LOAF_VERSION);
        wp_enqueue_script('loaf-aggregator', LOAF_URL . 'assets/engine/loaf-aggregator.js', array(), LOAF_VERSION, true);
        wp_enqueue_script('loaf-template-fields', LOAF_URL . 'assets/engine/loaf-template-fields.js', array(), LOAF_VERSION, true);
        wp_enqueue_script('loaf-guide', LOAF_URL . 'assets/engine/loaf-guide.js', array(), LOAF_VERSION, true);
        wp_enqueue_script('loaf-admin', LOAF_URL . 'assets/admin/admin.js', array('jquery', 'wp-color-picker', 'loaf-aggregator', 'loaf-template-fields', 'loaf-guide'), LOAF_VERSION, true);
        $id = $this->current_id();
        $o = Loaf_Settings::get($id);
        wp_localize_script(
            'loaf-admin',
            'loafAdmin',
            array(
                'restUrl' => esc_url_raw(rest_url('loaf/v1/')),
                'nonce' => wp_create_nonce('wp_rest'),
                'settingId' => $id,
                'engineUrl' => LOAF_URL . 'assets/engine/',
                'templates' => $this->fields()['templates'] ?? array(),
                'serviceBodies' => array_values(array_map('strval', $o['service_bodies'])),
            )
        );
    }

    /* ------------------------------------------------------------------ */

    public function handle_post(): void
    {
        if (empty($_POST['loaf_action'])) {
            return;
        }
        $action = sanitize_key(wp_unslash($_POST['loaf_action']));
        check_admin_referer('loaf_' . $action);
        $id = $this->current_id();
        $options = Loaf_Settings::get($id);
        $redirect = $this->url($id);
        switch ($action) {
            case 'save':
                if (! Loaf_Settings::current_user_can_modify($options)) {
                    wp_die(esc_html__('You may not change this meeting list.', 'loaf'));
                }
                Loaf_Settings::save($id, $this->collect($options));
                $tab = isset($_POST['loaf_tab']) ? sanitize_key(wp_unslash($_POST['loaf_tab'])) : '';
                $redirect = $this->url($id, array('saved' => 1, 'tab' => $tab));
                break;
            case 'export':
                if (! Loaf_Settings::current_user_can_modify($options)) {
                    wp_die(esc_html__('You may not export this meeting list.', 'loaf'));
                }
                Loaf_Public::send_json_download($options, $id);
                break;
            case 'export_all':
                if (! Loaf_Settings::current_user_can_manage()) {
                    wp_die(esc_html__('You may not export meeting lists.', 'loaf'));
                }
                $lists = array();
                foreach (Loaf_Settings::all() as $sid => $sname) {
                    $so = Loaf_Settings::get($sid);
                    if (Loaf_Settings::current_user_can_modify($so)) {
                        $lists[] = array('id' => $sid, 'name' => $sname, 'settings' => $so);
                    }
                }
                Loaf_Public::send_json_download(
                    array('loaf_export' => 'all', 'loaf_version' => LOAF_VERSION, 'lists' => $lists),
                    0
                );
                break;
            case 'import':
                $target = isset($_POST['import_target']) ? sanitize_key(wp_unslash($_POST['import_target'])) : 'replace';
                if (! in_array($target, array('replace', 'new', 'same'), true)) {
                    $target = 'replace';
                }
                if ($target === 'replace' && ! Loaf_Settings::current_user_can_modify($options)) {
                    wp_die(esc_html__('You may not change this meeting list.', 'loaf'));
                }
                if ($target !== 'replace' && ! Loaf_Settings::current_user_can_manage()) {
                    wp_die(esc_html__('You may not create meeting lists.', 'loaf'));
                }
                list($msg, $first) = $this->import($id, $target);
                $redirect = $this->url($first ? $first : $id, array('tab' => 'manage', 'loaf_msg' => rawurlencode($msg)));
                break;
            case 'rename':
                if (Loaf_Settings::current_user_can_modify($options)) {
                    $name = isset($_POST['setting_descr']) ? sanitize_text_field(wp_unslash($_POST['setting_descr'])) : '';
                    Loaf_Settings::set_name($id, $name !== '' ? $name : Loaf_Settings::name($id));
                }
                $redirect = $this->url($id, array('tab' => 'manage'));
                break;
            case 'duplicate':
                if (! Loaf_Settings::current_user_can_manage()) {
                    wp_die(esc_html__('You may not create meeting lists.', 'loaf'));
                }
                $new = Loaf_Settings::next_id();
                $copy = $options;
                $copy['authors'] = array(get_current_user_id());
                Loaf_Settings::save($new, $copy);
                /* translators: %s: name of the configuration that was copied */
                Loaf_Settings::set_name($new, sprintf(__('Copy of %s', 'loaf'), Loaf_Settings::name($id)));
                $redirect = $this->url($new, array('tab' => 'manage'));
                break;
            case 'delete':
                if ($id > 1 && Loaf_Settings::current_user_can_modify($options)) {
                    Loaf_Settings::delete($id);
                    $redirect = $this->url(1, array('tab' => 'manage'));
                }
                break;
            case 'link':
                if (Loaf_Settings::current_user_can_modify($options)) {
                    $mode = isset($_POST['link_mode']) && $_POST['link_mode'] === 'file' ? 'file' : 'generate';
                    update_option('loaf_link_' . $id, array('mode' => $mode));
                    $options['cache_time'] = isset($_POST['cache_time']) ? max(0, floatval($_POST['cache_time'])) : 0;
                    Loaf_Settings::save($id, $options);
                }
                $redirect = $this->url($id, array('tab' => 'publish', 'saved' => 1));
                break;
        }
        wp_safe_redirect($redirect);
        exit;
    }

    /** Read the posted form into the options, keeping keys this form does not show. */
    private function collect(array $options): array
    {
        // phpcs:disable WordPress.Security.NonceVerification.Missing -- verified in handle_post()
        $post = wp_unslash($_POST);
        $html_ok = current_user_can('unfiltered_html');
        foreach ($this->fields()['tabs'] as $tab) {
            foreach ($tab['fields'] as $f) {
                $k = $f['key'];
                switch ($f['type']) {
                    case 'checkbox':
                        $options[$k] = ! empty($post[$k]);
                        break;
                    case 'html':
                        $v = isset($post[$k]) ? (string) $post[$k] : '';
                        $options[$k] = $html_ok ? $v : wp_kses_post($v);
                        break;
                    case 'service_bodies':
                    case 'ids':
                        $v = isset($post[$k]) ? $post[$k] : array();
                        if (! is_array($v)) {
                            $v = preg_split('/[\s,]+/', (string) $v);
                        }
                        $options[$k] = array_values(array_filter(array_map('sanitize_text_field', $v), 'strlen'));
                        break;
                    case 'url':
                        $options[$k] = isset($post[$k]) ? esc_url_raw(trim((string) $post[$k])) : '';
                        if ($k === 'root_server') {
                            $options[$k] = rtrim($options[$k], '/');
                        }
                        break;
                    case 'radio':
                        if (isset($post[$k]) && array_key_exists((string) $post[$k], (array) $f['options'])) {
                            $options[$k] = (string) $post[$k];
                        }
                        break;
                    case 'number':
                        if (isset($post[$k]) && is_numeric($post[$k])) {
                            $options[$k] = $post[$k] + 0;
                        }
                        break;
                    case 'text':
                        // Queries keep their & and [] characters.
                        $options[$k] = isset($post[$k]) ? (in_array($k, array('custom_query', 'additional_list_custom_query'), true) ? trim(wp_strip_all_tags((string) $post[$k])) : sanitize_text_field((string) $post[$k])) : '';
                        if (in_array($k, array('nonmeeting_footer', 'meeting1_footer', 'meeting2_footer'), true) && $html_ok && isset($post[$k])) {
                            $options[$k] = (string) $post[$k];
                        }
                        break;
                    default:
                        if (isset($post[$k])) {
                            $options[$k] = sanitize_text_field((string) $post[$k]);
                        }
                }
            }
        }
        $options['extra_meetings_enabled'] = ! empty($options['extra_meetings']);
        // phpcs:enable
        return $options;
    }

    /**
     * Import one or more .json files.
     *
     * Each file is a single meeting list (Bread or Loaf export) or an "all
     * meeting lists" file from Export all. $target says where they go:
     *   replace - replace this meeting list (one single-list file only);
     *   new     - every list becomes a new meeting list with the next free number;
     *   same    - lists from an "all" file keep their numbers (replacing what is
     *             there); single-list files become new meeting lists.
     *
     * @return array{0:string,1:int} message, first meeting list number written (0 if none)
     */
    private function import(int $id, string $target): array
    {
        // phpcs:disable WordPress.Security.NonceVerification.Missing -- verified in handle_post()
        $files = $this->uploaded_files('import_file');
        // phpcs:enable
        if (empty($files)) {
            return array(__('Please choose a file to import.', 'loaf'), 0);
        }
        $entries = array();
        $problems = array();
        foreach ($files as $f) {
            if (strtolower(pathinfo($f['name'], PATHINFO_EXTENSION)) !== 'json') {
                /* translators: %s: file name */
                $problems[] = sprintf(__('%s is not a .json file.', 'loaf'), $f['name']);
                continue;
            }
            if (filesize($f['tmp_name']) > 5 * MB_IN_BYTES) {
                /* translators: %s: file name */
                $problems[] = sprintf(__('%s is larger than 5 MB.', 'loaf'), $f['name']);
                continue;
            }
            $text = (string) file_get_contents($f['tmp_name']); // phpcs:ignore
            while (strpos($text, "\xEF\xBB\xBF") === 0) {
                $text = substr($text, 3);
            }
            $data = json_decode($text, true);
            $base = trim(preg_replace('/\.json$/i', '', $f['label']));
            if (is_array($data) && isset($data['loaf_export'], $data['lists']) && $data['loaf_export'] === 'all' && is_array($data['lists'])) {
                foreach ($data['lists'] as $l) {
                    if (is_array($l) && isset($l['settings']) && is_array($l['settings'])) {
                        $entries[] = array(
                            'id' => isset($l['id']) ? intval($l['id']) : 0,
                            'name' => isset($l['name']) ? sanitize_text_field((string) $l['name']) : $base,
                            'settings' => $l['settings'],
                        );
                    }
                }
                continue;
            }
            if (! is_array($data) || isset($data[0])) {
                /* translators: %s: file name */
                $problems[] = sprintf(__('%s is not a meeting list configuration.', 'loaf'), $f['name']);
                continue;
            }
            if (isset($data['message']) && count($data) === 1) {
                $problems[] = $f['name'] . ': ' . sanitize_text_field((string) $data['message']);
                continue;
            }
            $entries[] = array('id' => 0, 'name' => $base, 'settings' => $data);
        }
        if (empty($entries)) {
            return array(implode(' ', $problems ? $problems : array(__('Nothing to import.', 'loaf'))), 0);
        }
        if ($target === 'replace' && count($entries) > 1) {
            return array(__('That is more than one meeting list. Choose "Add as new meeting lists" or "Use the numbers saved in the file".', 'loaf'), 0);
        }
        $done = array();
        $first = 0;
        foreach ($entries as $e) {
            $data = $e['settings'];
            if (! current_user_can('unfiltered_html')) {
                foreach (Loaf_Settings::HTML_KEYS as $k) {
                    if (isset($data[$k])) {
                        $data[$k] = wp_kses_post((string) $data[$k]);
                    }
                }
            }
            if ($target === 'replace') {
                $to = $id;
            } elseif ($target === 'same' && $e['id'] > 0) {
                $to = $e['id'];
                if (Loaf_Settings::exists($to) && ! Loaf_Settings::current_user_can_modify(Loaf_Settings::get($to))) {
                    /* translators: %d: meeting list number */
                    $problems[] = sprintf(__('Skipped meeting list %d: you may not change it.', 'loaf'), $to);
                    continue;
                }
            } else {
                $to = Loaf_Settings::next_id();
            }
            $data['authors'] = array(get_current_user_id());
            Loaf_Settings::save($to, $data);
            if ($target !== 'replace' && $e['name'] !== '') {
                Loaf_Settings::set_name($to, $e['name']);
            }
            $first = $first ? $first : $to;
            $done[] = $to . ': ' . Loaf_Settings::name($to);
        }
        /* translators: %s: list of meeting lists, e.g. "2: North Area, 3: South Area" */
        $msg = $done ? sprintf(__('Imported %s.', 'loaf'), implode(', ', $done)) : '';
        return array(trim($msg . ' ' . implode(' ', $problems)), $first);
    }

    /** Normalize one or many uploaded files under $field into a list of {name, tmp_name}. */
    private function uploaded_files(string $field): array
    {
        // phpcs:disable WordPress.Security.NonceVerification.Missing,WordPress.Security.ValidatedSanitizedInput -- verified in handle_post(); names sanitized below
        if (empty($_FILES[$field]['tmp_name'])) {
            return array();
        }
        $names = (array) $_FILES[$field]['name'];
        $tmps = (array) $_FILES[$field]['tmp_name'];
        // phpcs:enable
        $out = array();
        foreach ($tmps as $i => $tmp) {
            if ($tmp && is_uploaded_file($tmp)) {
                $raw = wp_unslash((string) ($names[$i] ?? 'import.json'));
                $out[] = array('name' => sanitize_file_name($raw), 'label' => sanitize_text_field($raw), 'tmp_name' => $tmp);
            }
        }
        return $out;
    }

    /* ------------------------------------------------------------------ */

    public function page(): void
    {
        $id = $this->current_id();
        $o = Loaf_Settings::get($id);
        $can = Loaf_Settings::current_user_can_modify($o);
        $link = add_query_arg('current-meeting-list', $id, home_url('/'));
        // phpcs:disable WordPress.Security.NonceVerification.Recommended
        $tab = isset($_GET['tab']) ? sanitize_key(wp_unslash($_GET['tab'])) : 'server';
        $msg = isset($_GET['loaf_msg']) ? sanitize_text_field(rawurldecode(wp_unslash($_GET['loaf_msg']))) : '';
        $saved = ! empty($_GET['saved']);
        // phpcs:enable
        $tabs = $this->fields()['tabs'];
        ?>
<div class="wrap loaf-admin">
    <h1><?php esc_html_e('Loaf Meeting Schedule', 'loaf'); ?> <span class="loaf-sub">– <?php echo esc_html($id . ': ' . Loaf_Settings::name($id)); ?></span></h1>
        <?php if ($saved) : ?>
        <div class="notice notice-success is-dismissible"><p><?php esc_html_e('Settings saved.', 'loaf'); ?></p></div>
        <?php endif; ?>
        <?php if ($msg !== '') : ?>
        <div class="notice notice-info is-dismissible"><p><?php echo esc_html($msg); ?></p></div>
        <?php endif; ?>
    <div class="loaf-topbar">
        <?php if (count(Loaf_Settings::all()) > 1) : ?>
        <form method="get" class="loaf-switch">
            <input type="hidden" name="page" value="<?php echo esc_attr(self::SLUG); ?>">
            <label for="loaf-switch"><?php esc_html_e('Meeting list:', 'loaf'); ?></label>
            <select id="loaf-switch" name="current-meeting-list" onchange="this.form.submit()">
                <?php foreach (Loaf_Settings::all() as $sid => $sname) : ?>
                <option value="<?php echo esc_attr($sid); ?>" <?php selected($sid, $id); ?>><?php echo esc_html($sid . ': ' . $sname); ?></option>
                <?php endforeach; ?>
            </select>
        </form>
        <?php endif; ?>
        <a class="button button-primary" target="_blank" rel="noopener" href="<?php echo esc_url(add_query_arg('generate', '1', $link)); ?>"><?php esc_html_e('Generate meeting list', 'loaf'); ?></a>
        <code class="loaf-link"><?php echo esc_html($link); ?></code>
    </div>
    <nav class="nav-tab-wrapper loaf-tabs">
        <?php foreach ($tabs as $t) : ?>
        <a href="#loaf-tab-<?php echo esc_attr($t['id']); ?>" data-tab="<?php echo esc_attr($t['id']); ?>" class="nav-tab<?php echo $tab === $t['id'] ? ' nav-tab-active' : ''; ?>"><?php echo esc_html($t['label']); ?></a>
        <?php endforeach; ?>
        <a href="#loaf-tab-publish" data-tab="publish" class="nav-tab<?php echo $tab === 'publish' ? ' nav-tab-active' : ''; ?>"><?php esc_html_e('Link and PDF', 'loaf'); ?></a>
        <a href="#loaf-tab-manage" data-tab="manage" class="nav-tab<?php echo $tab === 'manage' ? ' nav-tab-active' : ''; ?>"><?php esc_html_e('Configurations and backup', 'loaf'); ?></a>
        <a href="#loaf-tab-guide" data-tab="guide" class="nav-tab loaf-guide-tab<?php echo $tab === 'guide' ? ' nav-tab-active' : ''; ?>"><?php esc_html_e('Info and setup guide', 'loaf'); ?></a>
    </nav>
    <form method="post" id="loaf-settings-form" class="loaf-form">
        <?php wp_nonce_field('loaf_save'); ?>
        <input type="hidden" name="loaf_action" value="save">
        <input type="hidden" name="current-meeting-list" value="<?php echo esc_attr($id); ?>">
        <input type="hidden" name="loaf_tab" id="loaf_tab" value="<?php echo esc_attr($tab); ?>">
        <?php foreach ($tabs as $t) : ?>
        <div class="loaf-tab" id="loaf-tab-<?php echo esc_attr($t['id']); ?>" <?php echo $tab === $t['id'] ? '' : 'hidden'; ?>>
            <table class="form-table" role="presentation">
            <?php foreach ($t['fields'] as $f) {
                $this->field($f, $o);
            } ?>
            </table>
            <?php if ($can) {
                submit_button(__('Save changes', 'loaf'));
            } ?>
        </div>
        <?php endforeach; ?>
    </form>
    <div class="loaf-tab" id="loaf-tab-publish" <?php echo $tab === 'publish' ? '' : 'hidden'; ?>>
        <?php $this->publish_tab($id, $o, $link, $can); ?>
    </div>
    <div class="loaf-tab" id="loaf-tab-manage" <?php echo $tab === 'manage' ? '' : 'hidden'; ?>>
        <?php $this->manage_tab($id, $o, $can); ?>
    </div>
    <div class="loaf-tab" id="loaf-tab-guide" <?php echo $tab === 'guide' ? '' : 'hidden'; ?>>
        <div id="loaf-guide-mount"><p><?php esc_html_e('Loading the guide…', 'loaf'); ?></p></div>
    </div>
</div>
        <?php
    }

    private function field(array $f, array $o): void
    {
        $k = $f['key'];
        $v = $o[$k] ?? '';
        $id = 'loaf_' . $k;
        $show_if = isset($f['show_if']) ? ' data-show-if="' . esc_attr($f['show_if']) . '"' : '';
        echo '<tr' . $show_if . '><th scope="row"><label for="' . esc_attr($id) . '">' . esc_html($f['label']) . '</label></th><td>';
        switch ($f['type']) {
            case 'checkbox':
                echo '<input type="checkbox" id="' . esc_attr($id) . '" name="' . esc_attr($k) . '" value="1" ' . checked(! empty($v), true, false) . '>';
                break;
            case 'google_font':
                echo '<input type="text" class="regular-text loaf-gfont" id="' . esc_attr($id) . '" name="' . esc_attr($k) . '" value="' . esc_attr($v) . '" placeholder="' . esc_attr__('Start typing a font name', 'loaf') . '"> <span class="loaf-gfont-status"></span>';
                break;
            case 'radio':
                echo '<fieldset id="' . esc_attr($id) . '">';
                foreach ($f['options'] as $ov => $label) {
                    echo '<label style="display:block;margin:2px 0"><input type="radio" name="' . esc_attr($k) . '" value="' . esc_attr($ov) . '" ' . checked((string) $ov, (string) $v, false) . '> ' . esc_html($label) . '</label>';
                }
                echo '</fieldset>';
                break;
            case 'select':
                $opts = $f['options'];
                if ($opts === 'languages') {
                    $opts = $this->languages();
                } elseif ($opts === 'languages_or_same') {
                    $opts = array_merge(array('' => __('Same as main list', 'loaf')), $this->languages());
                }
                echo '<select id="' . esc_attr($id) . '" name="' . esc_attr($k) . '">';
                $found = false;
                foreach ($opts as $ov => $label) {
                    $sel = (string) $ov === (string) $v;
                    $found = $found || $sel;
                    echo '<option value="' . esc_attr($ov) . '" ' . selected($sel, true, false) . '>' . esc_html($label) . '</option>';
                }
                if (! $found && (string) $v !== '') {
                    echo '<option value="' . esc_attr($v) . '" selected>' . esc_html($v) . '</option>';
                }
                echo '</select>';
                break;
            case 'number':
                echo '<input type="number" class="small-text" id="' . esc_attr($id) . '" name="' . esc_attr($k) . '" value="' . esc_attr($v) . '"'
                    . (isset($f['min']) ? ' min="' . esc_attr($f['min']) . '"' : '')
                    . (isset($f['max']) ? ' max="' . esc_attr($f['max']) . '"' : '')
                    . ' step="' . esc_attr($f['step'] ?? 'any') . '">';
                break;
            case 'color':
                echo '<input type="text" class="loaf-color" id="' . esc_attr($id) . '" name="' . esc_attr($k) . '" value="' . esc_attr($v) . '">';
                break;
            case 'html':
                if (! empty($f['templates'])) {
                    echo '<p><select class="loaf-template-pick" data-editor="' . esc_attr($id) . '"><option value="">' . esc_html__('Start from a template…', 'loaf') . '</option>';
                    foreach (array_keys($this->fields()['templates'] ?? array()) as $name) {
                        echo '<option value="' . esc_attr($name) . '">' . esc_html($name) . '</option>';
                    }
                    echo '</select></p>';
                }
                wp_editor(
                    (string) $v,
                    $id,
                    array(
                        'textarea_name' => $k,
                        'textarea_rows' => 14,
                        'media_buttons' => true,
                        'tinymce' => array('wpautop' => false, 'verify_html' => false, 'entity_encoding' => 'raw'),
                        'wpautop' => false,
                    )
                );
                if (! empty($f['field_chips'])) {
                    echo '<div class="loaf-chips-mount" data-editor="' . esc_attr($id) . '"></div>';
                }
                break;
            case 'service_bodies':
                $val = implode(',', array_map('strval', (array) $v));
                echo '<input type="text" class="regular-text" id="' . esc_attr($id) . '" name="' . esc_attr($k) . '" value="' . esc_attr($val) . '">';
                echo ' <button type="button" class="button loaf-load-sb">' . esc_html__('Choose from server', 'loaf') . '</button>';
                echo '<div class="loaf-sb-list" hidden></div>';
                break;
            case 'ids':
                echo '<input type="text" class="regular-text" id="' . esc_attr($id) . '" name="' . esc_attr($k) . '" value="' . esc_attr(implode(',', (array) $v)) . '">';
                break;
            case 'url':
                echo '<input type="url" class="regular-text" id="' . esc_attr($id) . '" name="' . esc_attr($k) . '" value="' . esc_attr($v) . '">';
                if ($k === 'root_server') {
                    echo ' <button type="button" class="button loaf-test-server">' . esc_html__('Test', 'loaf') . '</button> <span class="loaf-test-result"></span>';
                    // Type-ahead search of the BMLT aggregator. No name attribute: it is never saved.
                    echo '<p style="margin-top:10px"><label for="loaf_find_sb"><strong>' . esc_html__('Find your service body', 'loaf') . '</strong></label><br>';
                    echo '<input type="text" class="regular-text" id="loaf_find_sb" placeholder="' . esc_attr__('Start typing your area or region', 'loaf') . '"> <span class="loaf-find-status"></span></p>';
                    echo '<p class="description">' . esc_html__('Searches every service body in the BMLT aggregator. Picking one fills in its BMLT server and selects it under Service bodies. You can also start typing a server name in the box above.', 'loaf') . '</p>';
                }
                break;
            default:
                echo '<input type="text" class="regular-text" id="' . esc_attr($id) . '" name="' . esc_attr($k) . '" value="' . esc_attr(is_array($v) ? implode(',', $v) : $v) . '">';
        }
        if (! empty($f['help'])) {
            echo '<p class="description">' . esc_html($f['help']) . '</p>';
        }
        echo '</td></tr>';
    }

    private function publish_tab(int $id, array $o, string $link, bool $can): void
    {
        $ls = Loaf_Settings::link_settings($id);
        $pdf = Loaf_Settings::published_pdf($id);
        ?>
        <h2><?php esc_html_e('The meeting list link', 'loaf'); ?></h2>
        <p><?php esc_html_e('Put this link on any page or menu. It works like the Bread link, so links you already shared keep working.', 'loaf'); ?></p>
        <p><input type="text" class="large-text code" readonly value="<?php echo esc_attr($link); ?>" onclick="this.select()"></p>
        <p><?php esc_html_e('Add &download=1 to download the PDF straight away. Shortcodes:', 'loaf'); ?>
            <code>[bread_button current_meeting_list="<?php echo esc_html($id); ?>" label="Meeting list"]</code>
            <code>[loaf_link current_meeting_list="<?php echo esc_html($id); ?>" download="1"]</code></p>
        <h2><?php esc_html_e('Download a file or build it fresh', 'loaf'); ?></h2>
        <form method="post">
            <?php wp_nonce_field('loaf_link'); ?>
            <input type="hidden" name="loaf_action" value="link">
            <input type="hidden" name="current-meeting-list" value="<?php echo esc_attr($id); ?>">
            <fieldset>
                <label><input type="radio" name="link_mode" value="generate" <?php checked($ls['mode'], 'generate'); ?>> <?php esc_html_e('Build the PDF fresh in the visitor\'s browser every time (always current).', 'loaf'); ?></label><br>
                <label><input type="radio" name="link_mode" value="file" <?php checked($ls['mode'], 'file'); ?>> <?php esc_html_e('Serve the published PDF file (fastest). If there is none yet, it is built fresh.', 'loaf'); ?></label>
            </fieldset>
            <p><label><?php esc_html_e('Treat the published file as out of date after', 'loaf'); ?>
                <input type="number" min="0" step="1" class="small-text" name="cache_time" value="<?php echo esc_attr($o['cache_time']); ?>"> <?php esc_html_e('hours (0 = never). Out-of-date files are rebuilt fresh for visitors.', 'loaf'); ?></label></p>
            <?php if ($can) {
                submit_button(__('Save link settings', 'loaf'), 'secondary');
            } ?>
        </form>
        <h2><?php esc_html_e('Published PDF', 'loaf'); ?></h2>
        <?php if ($pdf) : ?>
            <p><a href="<?php echo esc_url($pdf['url']); ?>" target="_blank" rel="noopener"><?php echo esc_html(basename($pdf['path'])); ?></a>
            – <?php echo esc_html(wp_date(get_option('date_format') . ' ' . get_option('time_format'), intval($pdf['time']))); ?>,
            <?php echo esc_html(size_format(intval($pdf['size']))); ?></p>
        <?php else : ?>
            <p><?php esc_html_e('No PDF has been published yet.', 'loaf'); ?></p>
        <?php endif; ?>
        <p><a class="button button-primary" target="_blank" rel="noopener" href="<?php echo esc_url(add_query_arg('generate', '1', $link)); ?>"><?php esc_html_e('Generate now', 'loaf'); ?></a>
        <?php esc_html_e('On the page that opens, choose "Save as the published PDF".', 'loaf'); ?></p>
        <?php
    }

    private function manage_tab(int $id, array $o, bool $can): void
    {
        ?>
        <div class="loaf-card">
        <h2><?php esc_html_e('Configuration Manager', 'loaf'); ?></h2>
        <p><?php esc_html_e('Loaf can support multiple meeting lists. Each meeting list has an integer ID and a text description that help you identify the configuration (or "settings") that will be used to generate the meeting list. The ID of the configuration is used in the link that generates the meeting list (e.g. ?current-meeting-list=2 generates the meeting list with ID 2).', 'loaf'); ?></p>

        <h3><?php esc_html_e('Current Meeting List', 'loaf'); ?></h3>
        <p><?php esc_html_e('Meeting List ID:', 'loaf'); ?> <strong><?php echo esc_html($id); ?></strong></p>
        <form method="post">
            <?php wp_nonce_field('loaf_rename'); ?>
            <input type="hidden" name="loaf_action" value="rename">
            <input type="hidden" name="current-meeting-list" value="<?php echo esc_attr($id); ?>">
            <p><label for="loaf-setting-descr"><?php esc_html_e('Configuration Name:', 'loaf'); ?></label>
            <input type="text" id="loaf-setting-descr" name="setting_descr" value="<?php echo esc_attr(Loaf_Settings::name($id)); ?>">
            <?php submit_button(__('Save Configuration Name', 'loaf'), 'primary', 'submit', false); ?></p>
        </form>

        <h3><?php esc_html_e('Configuration Selection', 'loaf'); ?></h3>
        <form method="get">
            <input type="hidden" name="page" value="<?php echo esc_attr(self::SLUG); ?>">
            <input type="hidden" name="tab" value="manage">
            <p><label for="loaf-load-config"><?php esc_html_e('Select Configuration:', 'loaf'); ?></label>
            <select id="loaf-load-config" name="current-meeting-list">
                <?php foreach (Loaf_Settings::all() as $sid => $sname) : ?>
                <option value="<?php echo esc_attr($sid); ?>" <?php selected($sid, $id); ?>><?php echo esc_html($sid . ': ' . $sname); ?></option>
                <?php endforeach; ?>
            </select>
            <?php submit_button(__('Load Configuration', 'loaf'), 'primary', '', false); ?></p>
        </form>
        <hr>
        <form method="post" class="loaf-inline">
            <?php wp_nonce_field('loaf_duplicate'); ?>
            <input type="hidden" name="loaf_action" value="duplicate">
            <input type="hidden" name="current-meeting-list" value="<?php echo esc_attr($id); ?>">
            <?php submit_button(__('Duplicate Current Configuration', 'loaf'), 'primary', 'submit', false); ?>
        </form>
        <?php if ($id > 1 && $can) : ?>
        <form method="post" class="loaf-inline" onsubmit="return confirm('<?php echo esc_js(__('Delete this configuration? This cannot be undone.', 'loaf')); ?>');">
            <?php wp_nonce_field('loaf_delete'); ?>
            <input type="hidden" name="loaf_action" value="delete">
            <input type="hidden" name="current-meeting-list" value="<?php echo esc_attr($id); ?>">
            <?php submit_button(__('Delete Current Configuration', 'loaf'), 'delete', 'submit', false); ?>
        </form>
        <?php endif; ?>
        </div>

        <h2><?php esc_html_e('Export', 'loaf'); ?></h2>
        <p><?php esc_html_e('Download these settings as a .json file. The file has the same format as Bread\'s export, so Bread, Loaf and the Loaf standalone app can all read it.', 'loaf'); ?></p>
        <form method="post">
            <?php wp_nonce_field('loaf_export'); ?>
            <input type="hidden" name="loaf_action" value="export">
            <input type="hidden" name="current-meeting-list" value="<?php echo esc_attr($id); ?>">
            <?php submit_button(__('Export JSON', 'loaf'), 'primary', 'submit', false); ?>
        </form>

        <h2><?php esc_html_e('Import', 'loaf'); ?></h2>
        <p><?php esc_html_e('Load settings from .json files exported by Bread (any version) or Loaf. You can pick several files at once, or an "all meeting lists" file from Export all below.', 'loaf'); ?></p>
        <form method="post" enctype="multipart/form-data" class="loaf-import" onsubmit="var t=this.querySelector('input[name=import_target]:checked');return !t||t.value==='new'||confirm(t.value==='replace'?'<?php echo esc_js(__('Replace the current settings of this meeting list with the imported file?', 'loaf')); ?>':'<?php echo esc_js(__('Meeting lists with the same numbers will be replaced. Continue?', 'loaf')); ?>');">
            <?php wp_nonce_field('loaf_import'); ?>
            <input type="hidden" name="loaf_action" value="import">
            <input type="hidden" name="current-meeting-list" value="<?php echo esc_attr($id); ?>">
            <p><input type="file" name="import_file[]" accept=".json,application/json" multiple required></p>
            <fieldset>
                <label style="display:block"><input type="radio" name="import_target" value="replace" checked>
                <?php
                /* translators: %d: meeting list number */
                echo esc_html(sprintf(__('Replace this meeting list (%d) – one file only', 'loaf'), $id));
                ?></label>
                <?php if (Loaf_Settings::current_user_can_manage()) : ?>
                <label style="display:block"><input type="radio" name="import_target" value="new"> <?php esc_html_e('Add as new meeting lists (each file gets the next free number)', 'loaf'); ?></label>
                <label style="display:block"><input type="radio" name="import_target" value="same"> <?php esc_html_e('Use the numbers saved in an "all meeting lists" file (replaces lists with the same numbers, so links keep working)', 'loaf'); ?></label>
                <?php endif; ?>
            </fieldset>
            <?php submit_button(__('Import JSON', 'loaf'), 'primary', 'submit', false); ?>
        </form>

        <?php if (Loaf_Settings::current_user_can_manage()) : ?>
        <h2><?php esc_html_e('All meeting lists', 'loaf'); ?></h2>
        <p><?php esc_html_e('Each meeting list has its own number. Change the number at the end of the link to show a different list.', 'loaf'); ?></p>
        <table class="widefat striped loaf-lists" style="max-width:900px">
            <thead><tr><th><?php esc_html_e('Number', 'loaf'); ?></th><th><?php esc_html_e('Name', 'loaf'); ?></th><th><?php esc_html_e('Link', 'loaf'); ?></th><th></th></tr></thead>
            <tbody>
            <?php foreach (Loaf_Settings::all() as $sid => $sname) : ?>
                <?php $slink = add_query_arg('current-meeting-list', $sid, home_url('/')); ?>
                <tr>
                    <td><?php echo esc_html($sid); ?></td>
                    <td><a href="<?php echo esc_url($this->url($sid)); ?>"><?php echo esc_html($sname); ?></a></td>
                    <td><a href="<?php echo esc_url($slink); ?>" target="_blank" rel="noopener"><code><?php echo esc_html($slink); ?></code></a></td>
                    <td><?php echo $sid === $id ? esc_html__('(editing)', 'loaf') : ''; ?></td>
                </tr>
            <?php endforeach; ?>
            </tbody>
        </table>
        <form method="post" style="margin-top:12px">
            <?php wp_nonce_field('loaf_export_all'); ?>
            <input type="hidden" name="loaf_action" value="export_all">
            <input type="hidden" name="current-meeting-list" value="<?php echo esc_attr($id); ?>">
            <?php submit_button(__('Export all meeting lists', 'loaf'), 'secondary', 'submit', false); ?>
            <span class="description"><?php esc_html_e('One .json file with every list, its name and its number. Import it on another site with "Use the numbers saved in the file" to keep the same links.', 'loaf'); ?></span>
        </form>
        <?php endif; ?>
        <?php
    }
}
