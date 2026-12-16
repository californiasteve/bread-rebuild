<?php
/**
 * Plugin Name:       Loaf – Meeting List PDF Generator
 * Description:       Builds printable BMLT meeting lists (PDF) from a link or button. A from-scratch, Bread-compatible rebuild: existing Bread settings, links, shortcodes and exported JSON files keep working. The PDF is made in the visitor's browser, so no mPDF or server PDF library is needed.
 * Version:           1.0.12
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            Bread rebuild project
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       loaf
 *
 * @package Loaf
 */

if (! defined('ABSPATH')) {
    exit;
}

define('LOAF_VERSION', '1.0.12');
define('LOAF_FILE', __FILE__);
define('LOAF_DIR', plugin_dir_path(__FILE__));
define('LOAF_URL', plugin_dir_url(__FILE__));

require_once LOAF_DIR . 'includes/class-loaf-settings.php';
require_once LOAF_DIR . 'includes/class-loaf-public.php';
if (is_admin()) {
    require_once LOAF_DIR . 'includes/class-loaf-admin.php';
}

/**
 * Bread handles the same links very early.  When it is still active it wins,
 * so tell the admin and stay out of the way on the public side.
 */
function loaf_bread_is_active(): bool
{
    return defined('BREAD_VERSION') || class_exists('Bread', false);
}

add_action(
    'plugins_loaded',
    function () {
        if (! loaf_bread_is_active()) {
            new Loaf_Public();
        }
        if (is_admin()) {
            new Loaf_Admin();
        }
    },
    20
);

register_activation_hook(
    __FILE__,
    function () {
        // Give administrators Bread's capability so delegated editors keep working.
        $role = get_role('administrator');
        if ($role && ! $role->has_cap('manage_bread')) {
            $role->add_cap('manage_bread');
        }
        // Create configuration 1 from the default template only if Bread never did.
        if (false === get_option(Loaf_Settings::OPTIONS_NAME)) {
            Loaf_Settings::get(1);
        }
    }
);
