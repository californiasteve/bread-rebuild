<?php
/**
 * Stand-alone page shown by the meeting list link.  It is printed without the
 * theme so it loads fast and nothing interferes with the PDF layout.
 *
 * @package Loaf
 * @var array  $cfg
 * @var string $title
 */
if (! defined('ABSPATH')) {
    exit;
}
?><!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title><?php echo esc_html($title . ' – ' . get_bloginfo('name')); ?></title>
<link rel="stylesheet" href="<?php echo esc_url(LOAF_URL . 'assets/engine/loaf-viewer.css?ver=' . LOAF_VERSION); ?>">
<?php foreach (Loaf_Public::engine_scripts() as $src) : ?>
<script src="<?php echo esc_url($src); ?>"></script><?php // phpcs:ignore WordPress.WP.EnqueuedResources ?>
<?php endforeach; ?>
<script src="<?php echo esc_url(LOAF_URL . 'assets/engine/loaf-viewer.js?ver=' . LOAF_VERSION); ?>"></script><?php // phpcs:ignore WordPress.WP.EnqueuedResources ?>
</head>
<body style="margin:0;background:#f6f7f7">
<div id="loaf-app">
  <h1 style="font-family:sans-serif;font-size:22px;max-width:1100px;margin:16px auto 0;padding:0 16px"><?php echo esc_html(get_bloginfo('name')); ?> – <?php echo esc_html($title); ?></h1>
  <div id="loaf-viewer"></div>
  <noscript><p style="max-width:1100px;margin:0 auto;padding:16px"><?php esc_html_e('JavaScript is needed to build the meeting list PDF.', 'loaf'); ?></p></noscript>
</div>
<script>
(function () {
  var cfg = <?php echo wp_json_encode($cfg, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES); ?>;
  var v = new LoafViewer(document.getElementById('loaf-viewer'), cfg);
  v.run();
})();
</script>
</body>
</html>
