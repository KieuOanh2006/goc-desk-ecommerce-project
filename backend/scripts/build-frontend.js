const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '../..');
const backendRoot = path.resolve(__dirname, '..');
const outputRoot = path.join(backendRoot, 'dist', 'public');
const pages = [
  'account.html',
  'admin-customers.html',
  'admin-content.html',
  'admin-newsletter.html',
  'admin-commerce.html',
  'admin-dashboard.html',
  'admin-loyalty.html',
  'admin-orders.html',
  'admin-products.html',
  'admin-reviews.html',
  'admin-setups.html',
  'admin-support.html',
  'admin-staff.html',
  'admin-support-requests.html',
  'cart.html',
  'checkout.html',
  'index.html',
  'news.html',
  'newsletter-preferences.html',
  'points.html',
  'product-detail.html',
  'products.html',
  'setup-3d.html',
  'warranty.html',
];
const directories = [
  { source: 'js', extensions: new Set(['.js']) },
  { source: 'css', extensions: new Set(['.css']) },
  { source: 'images', extensions: new Set(['.jpg', '.jpeg', '.png', '.webp', '.svg', '.ico', '.mp4', '.webm']) },
  { source: 'fonts', extensions: new Set(['.css', '.ttf', '.woff', '.woff2', '.otf']) },
  { source: 'Videos', extensions: new Set(['.mp4', '.webm']) },
];

function copyAllowedFiles(sourceDirectory, targetDirectory, extensions) {
  for (const entry of fs.readdirSync(sourceDirectory, { withFileTypes: true })) {
    const sourcePath = path.join(sourceDirectory, entry.name);
    const targetPath = path.join(targetDirectory, entry.name);
    if (entry.isDirectory()) {
      copyAllowedFiles(sourcePath, targetPath, extensions);
    } else if (entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())) {
      fs.mkdirSync(targetDirectory, { recursive: true });
      fs.copyFileSync(sourcePath, targetPath);
    }
  }
}

function assertSafeOutputPath(targetPath) {
  const relativePath = path.relative(backendRoot, targetPath);
  if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error('Frontend build output must remain inside backend/dist/public.');
  }

  const segments = relativePath.split(path.sep);
  let currentPath = backendRoot;
  for (const segment of segments) {
    currentPath = path.join(currentPath, segment);
    let stat;
    try {
      stat = fs.lstatSync(currentPath);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    if (stat.isSymbolicLink()) {
      throw new Error('Frontend build output cannot pass through a symbolic link or junction.');
    }
  }

  const realBackendRoot = fs.realpathSync(backendRoot);
  const realOutputParent = fs.existsSync(path.dirname(targetPath))
    ? fs.realpathSync(path.dirname(targetPath))
    : realBackendRoot;
  const realRelativePath = path.relative(realBackendRoot, realOutputParent);
  if (realRelativePath.startsWith('..') || path.isAbsolute(realRelativePath)) {
    throw new Error('Frontend build output resolves outside backend/.');
  }
}

function buildFrontend() {
  assertSafeOutputPath(outputRoot);
  fs.rmSync(outputRoot, { recursive: true, force: true });
  fs.mkdirSync(outputRoot, { recursive: true });
  for (const page of pages) {
    const sourceHtml = fs.readFileSync(path.join(projectRoot, page), 'utf8');
    const htmlWithApiConfig = sourceHtml.replace(
      '</head>',
      '  <script src="/js/api-config.js"></script>\n</head>',
    );
    if (htmlWithApiConfig === sourceHtml) {
      throw new Error(`Frontend page is missing a closing head tag: ${page}`);
    }
    fs.writeFileSync(path.join(outputRoot, page), htmlWithApiConfig);
  }
  for (const directory of directories) {
    copyAllowedFiles(
      path.join(projectRoot, directory.source),
      path.join(outputRoot, directory.source),
      directory.extensions,
    );
  }
  fs.writeFileSync(
    path.join(outputRoot, 'js', 'api-config.js'),
    'window.GOCDESK_API_BASE_URL = window.GOCDESK_API_BASE_URL || window.location.origin;\n',
  );
  return { outputRoot, pages: [...pages] };
}

if (require.main === module) {
  const result = buildFrontend();
  console.log(`Built ${result.pages.length} approved pages into backend/dist/public.`);
}

module.exports = { assertSafeOutputPath, buildFrontend, pages };
