<?php
/**
 * Public side: the meeting list link, settings export link, shortcodes and
 * the REST endpoints the in-browser generator uses.
 *
 * @package Loaf
 */

if (! defined('ABSPATH')) {
    exit;
}

class Loaf_Public
{
    public function __construct()
    {
        // Run early, like Bread, so no theme output gets in the way.
        add_action('template_redirect', array($this, 'handle_requests'), 1);
        add_action('rest_api_init', array($this, 'register_routes'));
        add_shortcode('bread_button', array($this, 'shortcode_button'));
        add_shortcode('loaf_button', array($this, 'shortcode_button'));
        add_shortcode('loaf_link', array($this, 'shortcode_link'));
        add_shortcode('loaf_setup_helper', array($this, 'shortcode_setup_helper'));
    }

    private static function requested_id(string $key): int
    {
        // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        $v = isset($_REQUEST[$key]) ? sanitize_text_field(wp_unslash($_REQUEST[$key])) : '';
        $id = intval($v);
        return $id > 0 ? $id : 1;
    }

    public function handle_requests(): void
    {
        // phpcs:disable WordPress.Security.NonceVerification.Recommended
        if (isset($_GET['export-meeting-list'])) {
            $this->export_settings(self::requested_id('export-meeting-list'));
        }
        if (isset($_GET['current-meeting-list'])) {
            $this->meeting_list_page(self::requested_id('current-meeting-list'));
        }
        // phpcs:enable
    }

    /** Public JSON export (Bread's ?export-meeting-list=N). */
    public function export_settings(int $id): void
    {
        if (! Loaf_Settings::exists($id)) {
            status_header(404);
            exit;
        }
        $o = Loaf_Settings::get($id);
        $out = $o;
        if (! Loaf_Settings::current_user_can_modify($o) && ! empty($o['protection_password'])) {
            $out = array('message' => 'This configuration is protected by a password. It cannot be exported anonymously.');
        }
        self::send_json_download($out, $id);
    }

    public static function send_json_download(array $data, int $id): void
    {
        $blogname = str_replace(' - ', ' ', get_option('blogname') . '-' . ($id > 0 ? Loaf_Settings::name($id) : 'all-meeting-lists'));
        $blogname = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower($blogname)), '-');
        $file = $blogname . gmdate('m-d-Y') . '.json';
        $json = wp_json_encode($data);
        nocache_headers();
        header('Content-Type: application/json; charset=utf-8');
        header('Content-Disposition: attachment; filename=' . $file);
        header('Content-Length: ' . strlen($json));
        echo $json; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
        exit;
    }

    /** The page behind the meeting list link: serves the published PDF or builds a fresh one in the browser. */
    public function meeting_list_page(int $id): void
    {
        if (! Loaf_Settings::exists($id)) {
            status_header(404);
            wp_die(esc_html__('This meeting list does not exist.', 'loaf'));
        }
        $link = Loaf_Settings::link_settings($id);
        $published = Loaf_Settings::published_pdf($id);
        // phpcs:disable WordPress.Security.NonceVerification.Recommended
        $force = isset($_GET['nocache']) || isset($_GET['custom_query']) || isset($_GET['service_bodies']) || isset($_GET['generate']);
        $download = ! empty($_GET['download']);
        // phpcs:enable
        if ($published && ! $force && $link['mode'] === 'file') {
            $options = Loaf_Settings::get($id);
            $hours = floatval($options['cache_time']);
            $fresh = $hours <= 0 || (time() - intval($published['time'])) < $hours * HOUR_IN_SECONDS;
            if ($fresh) {
                $this->serve_file($published, $download);
            }
        }
        $this->render_generator($id, $download, $published);
    }

    private function serve_file(array $pdf, bool $download): void
    {
        nocache_headers();
        header('Content-Type: application/pdf');
        header('Content-Length: ' . filesize($pdf['path']));
        header('Content-Disposition: ' . ($download ? 'attachment' : 'inline') . '; filename="' . basename($pdf['name'] ?? 'meetinglist.pdf') . '"');
        readfile($pdf['path']); // phpcs:ignore WordPress.WP.AlternativeFunctions
        exit;
    }

    public static function engine_scripts(): array
    {
        $base = LOAF_URL . 'assets/engine/';
        $files = array('vendor/jspdf.umd.min.js', 'vendor/qrcode.js', 'lang.js', 'loaf-options.js', 'loaf-content.js', 'loaf-render.js', 'loaf-engine.js');
        return array_map(
            function ($f) use ($base) {
                return $base . $f . '?ver=' . LOAF_VERSION;
            },
            $files
        );
    }

    public static function client_config(int $id, array $extra = array()): array
    {
        $options = Loaf_Settings::get($id);
        $can_publish = is_user_logged_in() && Loaf_Settings::current_user_can_modify($options);
        $published = Loaf_Settings::published_pdf($id);
        return array_merge(
            array(
                'settingId' => $id,
                'settingName' => Loaf_Settings::name($id),
                'config' => Loaf_Settings::public_options($options),
                'fontsUrl' => LOAF_URL . 'assets/engine/fonts/',
                'wheelchairUrl' => LOAF_URL . 'assets/engine/wheelchair.png',
                'restUrl' => esc_url_raw(rest_url('loaf/v1/')),
                'nonce' => $can_publish ? wp_create_nonce('wp_rest') : '',
                'canPublish' => $can_publish,
                'protected' => ! empty($options['include_protection']),
                'published' => $published ? array('url' => $published['url'], 'time' => intval($published['time'])) : null,
                'siteName' => get_bloginfo('name'),
            ),
            $extra
        );
    }

    private function render_generator(int $id, bool $download, ?array $published): void
    {
        $cfg = self::client_config($id, array('autoDownload' => $download));
        nocache_headers();
        header('Content-Type: text/html; charset=utf-8');
        $title = Loaf_Settings::name($id);
        include LOAF_DIR . 'templates/generator-page.php';
        exit;
    }

    /* ------------------------------------------------------------------ */

    public function shortcode_button($atts): string
    {
        $atts = shortcode_atts(array('label' => __('Generate PDF', 'loaf'), 'current_meeting_list' => '1', 'class' => '', 'download' => ''), $atts);
        $url = add_query_arg('current-meeting-list', intval($atts['current_meeting_list']), home_url('/'));
        if (! empty($atts['download'])) {
            $url = add_query_arg('download', '1', $url);
        }
        $classes = trim('bread_button loaf_button ' . $atts['class']);
        return '<a class="' . esc_attr($classes) . '" href="' . esc_url($url) . '" target="_blank" rel="noopener">' . esc_html($atts['label']) . '</a>';
    }

    public function shortcode_link($atts): string
    {
        $atts = shortcode_atts(array('label' => __('Meeting list (PDF)', 'loaf'), 'current_meeting_list' => '1', 'download' => '', 'class' => ''), $atts);
        $url = add_query_arg('current-meeting-list', intval($atts['current_meeting_list']), home_url('/'));
        if (! empty($atts['download'])) {
            $url = add_query_arg('download', '1', $url);
        }
        return '<a class="' . esc_attr(trim('loaf_link ' . $atts['class'])) . '" href="' . esc_url($url) . '" target="_blank" rel="noopener">' . esc_html($atts['label']) . '</a>';
    }

    /**
     * [loaf_setup_helper]: a step-by-step form that builds a meeting list
     * settings file (config.json) for people who don't write code.
     */
    public function shortcode_setup_helper($atts): string
    {
        $base = LOAF_URL . 'assets/engine/';
        $deps = array();
        $files = array('vendor/jspdf.umd.min.js', 'vendor/qrcode.js', 'lang.js', 'loaf-options.js', 'loaf-content.js', 'loaf-render.js', 'loaf-engine.js', 'loaf-viewer.js', 'loaf-aggregator.js', 'loaf-helper.js');
        foreach ($files as $f) {
            $handle = 'loaf-h-' . sanitize_key(str_replace(array('/', '.js'), array('-', ''), $f));
            wp_enqueue_script($handle, $base . $f, $deps, LOAF_VERSION, true);
            $deps = array($handle);
        }
        wp_enqueue_style('loaf-viewer', $base . 'loaf-viewer.css', array(), LOAF_VERSION);
        wp_enqueue_style('loaf-helper', $base . 'loaf-helper.css', array(), LOAF_VERSION);
        return '<div class="loaf-helper" data-engine="' . esc_url($base) . '"></div>';
    }

    /* ------------------------------------------------------------------ */

    public function register_routes(): void
    {
        register_rest_route(
            'loaf/v1',
            '/bmlt/(?P<id>\d+)',
            array(
                'methods' => 'GET',
                'callback' => array($this, 'rest_bmlt'),
                'permission_callback' => '__return_true',
                'args' => array('path' => array('required' => true, 'type' => 'string')),
            )
        );
        register_rest_route(
            'loaf/v1',
            '/image/(?P<id>\d+)',
            array(
                'methods' => 'GET',
                'callback' => array($this, 'rest_image'),
                'permission_callback' => '__return_true',
                'args' => array('url' => array('required' => true, 'type' => 'string')),
            )
        );
        register_rest_route(
            'loaf/v1',
            '/pdf/(?P<id>\d+)',
            array(
                array(
                    'methods' => 'POST',
                    'callback' => array($this, 'rest_publish_pdf'),
                    'permission_callback' => function ($req) {
                        $id = intval($req['id']);
                        return Loaf_Settings::exists($id) && Loaf_Settings::current_user_can_modify(Loaf_Settings::get($id));
                    },
                ),
                array(
                    'methods' => 'DELETE',
                    'callback' => array($this, 'rest_delete_pdf'),
                    'permission_callback' => function ($req) {
                        $id = intval($req['id']);
                        return Loaf_Settings::exists($id) && Loaf_Settings::current_user_can_modify(Loaf_Settings::get($id));
                    },
                ),
            )
        );
        register_rest_route(
            'loaf/v1',
            '/server',
            array(
                'methods' => 'GET',
                'callback' => array($this, 'rest_server'),
                'permission_callback' => array('Loaf_Settings', 'current_user_can_manage'),
                'args' => array(
                    'root' => array('required' => true, 'type' => 'string'),
                    'path' => array('required' => true, 'type' => 'string'),
                ),
            )
        );
    }

    private static function remote_json(string $url, array $options = array())
    {
        $args = array('timeout' => 60, 'headers' => array('Accept' => 'application/json'));
        if (! empty($options['user_agent']) && $options['user_agent'] !== 'None') {
            $args['user-agent'] = $options['user_agent'];
        }
        if (! empty($options['sslverify'])) {
            $args['sslverify'] = false;
        }
        // The URL is the BMLT server an administrator configured, so ordinary requests are fine (it may use a custom port).
        $res = wp_remote_get($url, $args);
        if (is_wp_error($res)) {
            return $res;
        }
        $code = wp_remote_retrieve_response_code($res);
        if ($code < 200 || $code >= 400) {
            return new WP_Error('loaf_bmlt', 'BMLT server returned HTTP ' . $code, array('status' => 502));
        }
        $data = json_decode(wp_remote_retrieve_body($res), true);
        if ($data === null) {
            return new WP_Error('loaf_bmlt', 'BMLT server did not return JSON', array('status' => 502));
        }
        return $data;
    }

    private static function valid_bmlt_path(string $path): bool
    {
        return (bool) preg_match('#^client_interface/json/\?switcher=(GetSearchResults|GetFormats|GetServiceBodies|GetServerInfo|GetFieldKeys)(&|$)#', $path)
            && strpos($path, '..') === false;
    }

    /** Server-side fallback for BMLT queries, limited to the configured root server. */
    public function rest_bmlt(WP_REST_Request $req)
    {
        $id = intval($req['id']);
        if (! Loaf_Settings::exists($id)) {
            return new WP_Error('loaf_missing', 'Unknown meeting list', array('status' => 404));
        }
        $path = (string) $req->get_param('path');
        if (! self::valid_bmlt_path($path)) {
            return new WP_Error('loaf_path', 'Query not allowed', array('status' => 400));
        }
        $o = Loaf_Settings::get($id);
        $root = rtrim((string) $o['root_server'], '/');
        if ($root === '') {
            return new WP_Error('loaf_root', 'No BMLT server configured', array('status' => 400));
        }
        $key = 'loaf_bmlt_' . md5($root . '|' . $path);
        $cached = get_transient($key);
        if ($cached !== false) {
            return rest_ensure_response($cached);
        }
        $data = self::remote_json($root . '/' . $path, $o);
        if (is_wp_error($data)) {
            return $data;
        }
        set_transient($key, $data, 5 * MINUTE_IN_SECONDS);
        return rest_ensure_response($data);
    }

    /** Admin helper: query any BMLT server while setting up. */
    public function rest_server(WP_REST_Request $req)
    {
        $root = rtrim(esc_url_raw((string) $req->get_param('root')), '/');
        $path = (string) $req->get_param('path');
        if ($root === '' || ! self::valid_bmlt_path($path)) {
            return new WP_Error('loaf_path', 'Query not allowed', array('status' => 400));
        }
        $data = self::remote_json($root . '/' . $path);
        return is_wp_error($data) ? $data : rest_ensure_response($data);
    }

    /** Fetch an image used by a configuration (for images on other sites that do not allow cross-origin reads). */
    public function rest_image(WP_REST_Request $req)
    {
        $id = intval($req['id']);
        if (! Loaf_Settings::exists($id)) {
            return new WP_Error('loaf_missing', 'Unknown meeting list', array('status' => 404));
        }
        $url = (string) $req->get_param('url');
        $o = Loaf_Settings::get($id);
        $haystack = '';
        foreach (array('front_page_content', 'custom_section_content', 'pageheader_content', 'watermark', 'meeting_template_content', 'additional_list_template_content') as $k) {
            $haystack .= ' ' . wp_unslash((string) $o[$k]) . ' ' . (string) $o[$k];
        }
        // Only images that the configuration itself uses may be fetched.
        $variants = array($url, esc_url($url), str_replace('&', '&amp;', $url));
        $allowed = false;
        foreach ($variants as $v) {
            if ($v !== '' && strpos($haystack, $v) !== false) {
                $allowed = true;
                break;
            }
        }
        if (! $allowed || ! preg_match('#^https?://#i', $url)) {
            return new WP_Error('loaf_image', 'Image not allowed', array('status' => 403));
        }
        $key = 'loaf_img_' . md5($url);
        $cached = get_transient($key);
        if ($cached !== false) {
            return rest_ensure_response(array('dataUrl' => $cached));
        }
        $res = wp_safe_remote_get($url, array('timeout' => 30, 'limit_response_size' => 8 * MB_IN_BYTES));
        if (is_wp_error($res) || wp_remote_retrieve_response_code($res) !== 200) {
            return new WP_Error('loaf_image', 'Image could not be fetched', array('status' => 502));
        }
        $type = strtolower((string) wp_remote_retrieve_header($res, 'content-type'));
        $type = trim(explode(';', $type)[0]);
        if (! in_array($type, array('image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'), true)) {
            return new WP_Error('loaf_image', 'Not an image', array('status' => 415));
        }
        $data = 'data:' . $type . ';base64,' . base64_encode(wp_remote_retrieve_body($res)); // phpcs:ignore
        set_transient($key, $data, DAY_IN_SECONDS);
        return rest_ensure_response(array('dataUrl' => $data));
    }

    /** Save a PDF made in the browser so the link can serve it as a file. */
    public function rest_publish_pdf(WP_REST_Request $req)
    {
        $id = intval($req['id']);
        $files = $req->get_file_params();
        $body = '';
        if (! empty($files['file']['tmp_name']) && is_uploaded_file($files['file']['tmp_name'])) {
            $body = (string) file_get_contents($files['file']['tmp_name']); // phpcs:ignore
        } else {
            $body = (string) $req->get_body();
        }
        if (strlen($body) < 100 || substr($body, 0, 5) !== '%PDF-') {
            return new WP_Error('loaf_pdf', 'That is not a PDF file.', array('status' => 400));
        }
        if (strlen($body) > 40 * MB_IN_BYTES) {
            return new WP_Error('loaf_pdf', 'The PDF is too large.', array('status' => 413));
        }
        $up = wp_upload_dir();
        if (! empty($up['error'])) {
            return new WP_Error('loaf_pdf', $up['error'], array('status' => 500));
        }
        $dir = trailingslashit($up['basedir']) . 'loaf';
        if (! wp_mkdir_p($dir)) {
            return new WP_Error('loaf_pdf', 'Could not create the uploads/loaf folder.', array('status' => 500));
        }
        // Download name chosen by the browser ("<service body>-YYYY-MM-DD-HHMM.pdf").
        $download_name = sanitize_file_name((string) $req->get_param('name'));
        if ('' === $download_name || '.pdf' !== strtolower(substr($download_name, -4))) {
            $download_name = 'meetinglist_' . $id . '.pdf';
        }
        $old = get_option('loaf_pdf_' . $id);
        $name = 'meetinglist-' . $id . '-' . wp_generate_password(8, false, false) . '.pdf';
        $path = $dir . '/' . $name;
        if (false === file_put_contents($path, $body)) { // phpcs:ignore
            return new WP_Error('loaf_pdf', 'Could not write the PDF.', array('status' => 500));
        }
        if (is_array($old) && ! empty($old['path']) && file_exists($old['path']) && $old['path'] !== $path) {
            wp_delete_file($old['path']);
        }
        $info = array(
            'path' => $path,
            'url' => trailingslashit($up['baseurl']) . 'loaf/' . $name,
            'name' => $download_name,
            'time' => time(),
            'size' => strlen($body),
            'user' => get_current_user_id(),
        );
        update_option('loaf_pdf_' . $id, $info, false);
        return rest_ensure_response(array('url' => $info['url'], 'time' => $info['time'], 'size' => $info['size']));
    }

    public function rest_delete_pdf(WP_REST_Request $req)
    {
        $id = intval($req['id']);
        $old = get_option('loaf_pdf_' . $id);
        if (is_array($old) && ! empty($old['path']) && file_exists($old['path'])) {
            wp_delete_file($old['path']);
        }
        delete_option('loaf_pdf_' . $id);
        return rest_ensure_response(array('deleted' => true));
    }
}
