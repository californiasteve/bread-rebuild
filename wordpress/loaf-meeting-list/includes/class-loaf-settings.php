<?php
/**
 * Settings storage.  Uses the same WordPress options as the Bread plugin, so
 * existing Bread configurations are picked up unchanged and the two plugins
 * can be swapped back and forth.
 *
 *   bmlt_meeting_list_settings      id => name of every configuration
 *   bmlt_meeting_list_options       configuration 1
 *   bmlt_meeting_list_options_N     configuration N
 *
 * @package Loaf
 */

if (! defined('ABSPATH')) {
    exit;
}

class Loaf_Settings
{
    public const SETTINGS = 'bmlt_meeting_list_settings';
    public const OPTIONS_NAME = 'bmlt_meeting_list_options';
    public const COMPAT_BREAD_VERSION = '2.11.3';

    /** Keys that hold booleans. */
    public const BOOL_KEYS = array(
        'recurse_service_bodies', 'extra_meetings_enabled', 'include_protection', 'include_additional_list',
        'additional_list_virtual', 'additional_list_virtual_simple',
        'column_line', 'sslverify', 'suppress_heading', 'header_uppercase', 'header_bold', 'cont_header_shown',
        'remove_space', 'booklet_pages',
    );

    /** Keys holding HTML content. */
    public const HTML_KEYS = array(
        'front_page_content', 'custom_section_content', 'meeting_template_content',
        'additional_list_template_content', 'pageheader_content',
    );

    /** @return array<int,string> configuration id => name */
    public static function all(): array
    {
        $all = get_option(self::SETTINGS);
        if (! is_array($all) || empty($all)) {
            $all = array(1 => __('Default Setting', 'loaf'));
        }
        $out = array();
        foreach ($all as $id => $name) {
            $out[intval($id)] = is_string($name) ? $name : __('Setting', 'loaf') . ' ' . intval($id);
        }
        ksort($out);
        return $out;
    }

    public static function exists(int $id): bool
    {
        if ($id === 1) {
            return true;
        }
        return false !== get_option(self::option_name($id));
    }

    public static function option_name(int $id): string
    {
        return $id === 1 ? self::OPTIONS_NAME : self::OPTIONS_NAME . '_' . $id;
    }

    public static function name(int $id): string
    {
        $all = self::all();
        return $all[$id] ?? (__('Setting', 'loaf') . ' ' . $id);
    }

    public static function set_name(int $id, string $name): void
    {
        $all = self::all();
        $all[$id] = $name;
        update_option(self::SETTINGS, $all);
    }

    /** Raw stored options (null when missing). */
    public static function raw(int $id): ?array
    {
        $o = get_option(self::option_name($id));
        if (is_string($o)) {
            $maybe = maybe_unserialize($o);
            if (is_array($maybe)) {
                $o = $maybe;
            } else {
                $json = json_decode($o, true);
                $o = is_array($json) ? $json : null;
            }
        }
        return is_array($o) ? $o : null;
    }

    /** Normalized options for a configuration; creates configuration 1 from the default template. */
    public static function get(int $id): array
    {
        $raw = self::raw($id);
        if ($raw === null) {
            $raw = self::default_template();
            if ($id === 1) {
                update_option(self::option_name(1), self::normalize($raw));
                if (false === get_option(self::SETTINGS)) {
                    update_option(self::SETTINGS, array(1 => __('Default Setting', 'loaf')));
                }
            }
        }
        return self::normalize($raw);
    }

    public static function save(int $id, array $options): void
    {
        update_option(self::option_name($id), self::normalize($options));
        $all = self::all();
        if (! isset($all[$id])) {
            $all[$id] = __('Setting', 'loaf') . ' ' . $id;
            update_option(self::SETTINGS, $all);
        }
    }

    public static function next_id(): int
    {
        $max = 1;
        foreach (array_keys(self::all()) as $id) {
            $max = max($max, intval($id));
        }
        return $max + 1;
    }

    public static function delete(int $id): void
    {
        if ($id <= 1) {
            return;
        }
        delete_option(self::option_name($id));
        $all = self::all();
        unset($all[$id]);
        update_option(self::SETTINGS, $all);
        delete_option('loaf_pdf_' . $id);
    }

    public static function default_template(): array
    {
        $file = LOAF_DIR . 'templates/default.json';
        $json = file_exists($file) ? json_decode((string) file_get_contents($file), true) : null; // phpcs:ignore
        return is_array($json) ? $json : array();
    }

    private static function blank($v): bool
    {
        return ! isset($v) || (is_string($v) && trim($v) === '');
    }

    public static function to_bool($v): bool
    {
        if (is_bool($v)) {
            return $v;
        }
        if ($v === null) {
            return false;
        }
        $s = strtolower(trim((string) $v));
        return ! in_array($s, array('', '0', 'false', 'off', 'no'), true);
    }

    /**
     * Fill in defaults and upgrade settings written by older Bread versions.
     * Mirrors LoafOptions.normalize in the JavaScript engine.
     */
    public static function normalize(array $o): array
    {
        $fill = function ($k, $def) use (&$o) {
            if (self::blank($o[$k] ?? null)) {
                $o[$k] = $def;
            }
        };
        $fill_s = function ($k, $def) use (&$o) {
            if (! isset($o[$k])) {
                $o[$k] = $def;
            }
        };
        $fill('front_page_line_height', '1.0');
        $fill('city_list_separator', 'comma');
        $fill('front_page_font_size', '10');
        $fill('content_font_size', '9');
        $fill('header_font_size', $o['content_font_size']);
        $fill('pageheader_fontsize', $o['header_font_size']);
        if (floatval($o['pageheader_fontsize']) < 4) {
            $o['pageheader_fontsize'] = 6;
        }
        $fill('suppress_heading', false);
        $fill('header_text_color', '#ffffff');
        $fill('header_background_color', '#000000');
        $fill('pageheader_textcolor', '#000000');
        $fill('pageheader_backgroundcolor', '#ffffff');
        $fill('header_uppercase', false);
        $fill('header_bold', true);
        $fill('sub_header_shown', 'none');
        foreach (array('margin_top' => 3, 'margin_bottom' => 3, 'margin_left' => 3, 'margin_right' => 3, 'margin_footer' => 5, 'margin_header' => 10) as $k => $d) {
            $fill($k, $d);
        }
        $fill('column_gap', '5');
        $fill('content_line_height', '1.0');
        $fill('page_size', 'legal');
        $fill('page_orientation', 'L');
        $fill('page_fold', 'quad');
        $fill('meeting_sort', 'day');
        $fill_s('booklet_pages', false);
        $fill('booklet_columns', 1);
        $fill_s('borough_suffix', 'Borough');
        $fill_s('county_suffix', 'County');
        $fill_s('neighborhood_suffix', 'Neighborhood');
        $fill_s('city_suffix', 'City');
        $fill_s('meeting_template_content', '');
        $fill_s('additional_list_template_content', '');
        $fill('column_line', false);
        $fill('col_color', '#bfbfbf');
        $fill_s('custom_section_content', '');
        $fill('custom_section_line_height', '1');
        $fill('custom_section_font_size', '9');
        $fill('pagenumbering_font_size', '9');
        $fill_s('used_format_1', '');
        $fill('base_font', 'dejavusanscondensed');
        $fill('google_font_family', '');
        $fill('colorspace', 0);
        if (! isset($o['service_bodies'])) {
            $o['service_bodies'] = array();
        } elseif (! is_array($o['service_bodies'])) {
            $o['service_bodies'] = trim((string) $o['service_bodies']) === '' ? array() : array(trim((string) $o['service_bodies']));
        }
        $fill('recurse_service_bodies', true);
        $fill('extra_meetings_enabled', false);
        $fill('include_protection', false);
        $fill('weekday_language', 'en');
        $fill_s('additional_list_language', '');
        $fill('weekday_start', '1');
        $fill('include_additional_list', false);
        $fill('additional_list_virtual', false);
        $fill('additional_list_virtual_simple', false);
        $fill('additional_list_format_key', '');
        $fill('additional_list_sort_order', 'name');
        if (! self::to_bool($o['include_protection'])) {
            $o['protection_password'] = '';
        }
        $fill_s('protection_password', '');
        $fill_s('custom_query', '');
        $fill_s('additional_list_custom_query', '');
        $fill_s('user_agent', 'Mozilla/4.0 (compatible; MSIE 5.01; Windows NT 5.0) +bread');
        $fill('sslverify', false);
        $fill('cache_time', 0);
        $fill('wheelchair_size', '20px');
        foreach (array('extra_meetings', 'authors') as $k) {
            if (! isset($o[$k]) || ! is_array($o[$k])) {
                $o[$k] = (isset($o[$k]) && is_string($o[$k]) && trim($o[$k]) !== '') ? array(trim($o[$k])) : array();
            }
        }
        $fill_s('nonmeeting_footer', 'Page {PAGENO}');
        $fill_s('meeting1_footer', $o['nonmeeting_footer']);
        $fill_s('meeting2_footer', $o['nonmeeting_footer']);
        $fill('packTabledata', false);
        $fill('logging', false);
        $fill('simpleTables', false);
        $fill_s('root_server', '');
        $fill_s('front_page_content', '');
        $fill_s('pageheader_content', '');
        $fill_s('watermark', '');
        $fill('time_clock', '12');
        $fill_s('time_option', 1);
        $fill_s('remove_space', false);
        $fill('cont_header_shown', false);
        unset($o['include_meeting_email'], $o['bmlt_login_id'], $o['bmlt_login_password']);
        // Older Bread versions stored editor content with escaped quotes (\").  Clean it so the editor shows real HTML.
        foreach (self::HTML_KEYS as $k) {
            if (is_string($o[$k] ?? null) && (strpos($o[$k], '\\"') !== false || strpos($o[$k], "\\'") !== false)) {
                $o[$k] = stripslashes($o[$k]);
            }
        }
        return self::upgrade($o);
    }

    private static function version_less_than(string $version, array $s): bool
    {
        if (empty($s['bread_version'])) {
            return true;
        }
        $cur = explode('.', (string) $s['bread_version']);
        $test = explode('.', $version);
        foreach ($cur as $i => $part) {
            if ($i >= count($test)) {
                return false;
            }
            if (intval($part) > intval($test[$i])) {
                return false;
            }
            if (intval($part) < intval($test[$i])) {
                return true;
            }
        }
        return false;
    }

    private static function upgrade(array $s): array
    {
        if ($s['base_font'] === 'freesans') {
            $s['base_font'] = 'dejavusanscondensed';
        }
        if (empty($s['bread_version'])) {
            if (! in_array($s['meeting_sort'], array('weekday_area', 'weekday_city', 'weekday_county', 'day'), true)) {
                $s['weekday_language'] = 'en';
            }
            if ($s['page_fold'] === 'half') {
                if ($s['page_size'] === 'A5') {
                    $s['page_size'] = 'A4';
                }
                $s['page_orientation'] = 'L';
            }
            if ($s['page_fold'] === 'tri') {
                $s['page_orientation'] = 'L';
            }
            if (substr((string) $s['meeting_sort'], 0, 8) === 'weekday_') {
                $s['sub_header_shown'] = 'display';
            }
            if (isset($s['pageheader_text'])) {
                $s['pageheader_content'] = $s['pageheader_text'];
                unset($s['pageheader_text']);
            }
            $s['root_server'] = rtrim((string) $s['root_server'], '/');
            if ($s['root_server'] !== '' && substr($s['root_server'], 0, 4) !== 'http') {
                $s['root_server'] = 'http://' . $s['root_server'];
            }
        }
        if ($s['weekday_language'] === 'both') {
            $s['weekday_language'] = 'en_es';
        }
        if ($s['weekday_language'] === 'both_po') {
            $s['weekday_language'] = 'en_po';
        }
        if ($s['weekday_language'] === 'dk') {
            $s['weekday_language'] = 'da';
        }
        if ((string) $s['sub_header_shown'] === '0') {
            $s['sub_header_shown'] = 'none';
        }
        if ((string) $s['sub_header_shown'] === '1') {
            $s['sub_header_shown'] = 'display';
        }
        foreach (array('format_key', 'sort_order', 'language', 'custom_query', 'template_content') as $k) {
            if (! empty($s['asm_' . $k])) {
                if (empty($s['additional_list_' . $k])) {
                    $s['additional_list_' . $k] = $s['asm_' . $k];
                }
                unset($s['asm_' . $k]);
            }
        }
        foreach (self::BOOL_KEYS as $k) {
            $s[$k] = self::to_bool($s[$k] ?? false);
        }
        if (self::version_less_than('2.8', $s)) {
            if (in_array($s['page_fold'], array('half', 'full'), true) && isset($s['last_page_content']) && trim((string) $s['last_page_content']) !== '') {
                $s['custom_section_content'] = $s['last_page_content'];
                $s['custom_section_font_size'] = $s['last_page_font_size'] ?? $s['custom_section_font_size'];
                $s['custom_section_line_height'] = $s['last_page_line_height'] ?? $s['custom_section_line_height'];
                unset($s['last_page_content'], $s['last_page_line_height'], $s['last_page_font_size']);
            }
        }
        if (self::version_less_than('2.10', $s)) {
            $s['service_bodies'] = array();
            for ($i = 1; $i <= 5; $i++) {
                $v = $s['service_body_' . $i] ?? '';
                if (! empty($v) && $v !== 'Not Used') {
                    $s['service_bodies'][] = $v;
                }
                unset($s['service_body_' . $i]);
            }
            if ($s['base_font'] === 'arial') {
                $s['base_font'] = 'dejavusanscondensed';
            }
        }
        if (self::version_less_than('2.11', $s)) {
            $s['service_bodies'] = array_map(
                function ($sb) {
                    $parts = explode(',', (string) $sb);
                    return count($parts) > 1 ? $parts[1] : $parts[0];
                },
                $s['service_bodies']
            );
        }
        $s['service_bodies'] = array_values(array_filter(array_map('trim', array_map('strval', $s['service_bodies'])), 'strlen'));
        $s['bread_version'] = self::COMPAT_BREAD_VERSION;
        return $s;
    }

    /** Options safe to send to a browser: the PDF protection password is never exposed. */
    public static function public_options(array $o): array
    {
        $o['protection_password'] = '';
        unset($o['authors'], $o['user_agent']);
        return $o;
    }

    /** Can the current user edit this configuration?  Same rules as Bread. */
    public static function current_user_can_modify(array $options): bool
    {
        if (current_user_can('manage_options')) {
            return true;
        }
        if (! current_user_can('manage_bread')) {
            return false;
        }
        $authors = $options['authors'] ?? array();
        if (! is_array($authors) || empty($authors)) {
            return true;
        }
        return in_array(get_current_user_id(), array_map('intval', $authors), true);
    }

    public static function current_user_can_manage(): bool
    {
        return current_user_can('manage_options') || current_user_can('manage_bread');
    }

    /** Published PDF for a configuration (or null). */
    public static function published_pdf(int $id): ?array
    {
        $p = get_option('loaf_pdf_' . $id);
        if (! is_array($p) || empty($p['path']) || ! file_exists($p['path'])) {
            return null;
        }
        return $p;
    }

    /** Plugin-only settings for a configuration, kept outside Bread's options. */
    public static function link_settings(int $id): array
    {
        $s = get_option('loaf_link_' . $id);
        return wp_parse_args(is_array($s) ? $s : array(), array('mode' => 'generate'));
    }
}
