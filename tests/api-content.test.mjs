import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../js/api-content.js', import.meta.url), 'utf8');
const requests = [];
const notices = [];
const statusTarget = {
  querySelector() { return null; },
  prepend(node) { notices.push(node); },
};

function createSlide() {
  const image = { src: '' };
  const heading = { textContent: '' };
  const body = { textContent: '' };
  const link = { href: 'products.html' };
  const button = { textContent: '' };
  return {
    image, heading, body, link, button, hidden: false,
    querySelector(selector) {
      if (selector === 'img') return image;
      if (selector.includes('home-promo-copy')) return heading;
      if (selector.includes('home-promo-kicker')) return body;
      if (selector === 'a') return link;
      if (selector === '.home-promo-link') return button;
      return null;
    },
  };
}

function createVideo(slotName) {
  const sourceNode = { src: '', type: 'video/mp4', removeAttribute(name) { delete this[name]; } };
  const link = { href: 'news.html' };
  return {
    dataset: { contentVideoSlot: slotName },
    hidden: false,
    sourceNode,
    attributes: {},
    loads: 0,
    querySelector(selector) { return selector === 'source' ? sourceNode : null; },
    closest(selector) { return selector === 'a' ? link : null; },
    setAttribute(name, value) { this.attributes[name] = value; },
    load() { this.loads += 1; },
  };
}

const slides = [createSlide(), createSlide(), createSlide()];
const dots = [{ hidden: false }, { hidden: false }, { hidden: false }];
const videos = [createVideo('home-community'), createVideo('news-feature')];
const faqPanel = { querySelector() { return null; }, prepend(node) { notices.push(node); } };
const context = vm.createContext({
  document: {
    querySelector(selector) {
      if (selector === '.faq-panel') return faqPanel;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '[data-carousel-slide]') return slides;
      if (selector === '[data-content-video-slot]') return videos;
      if (selector === '[data-carousel-dot]') return dots;
      return [];
    },
    createElement: (tagName) => ({ tagName, dataset: {}, setAttribute(name, value) { this[name] = value; } }),
  },
  URL,
  GocDeskApi: {
    async request(path) {
      requests.push(path);
      return { ok: true, path };
    },
    async json(response) {
      const path = response.path.replace('/api/', '').split('?')[0];
      const data = path === 'contents' && response.path.includes('contentType=banner') ? [
        { contentKey: 'home.banner.2', contentType: 'banner', title: 'Banner thứ hai', body: 'Mô tả hai', mediaUrl: 'images/banner-two.jpg', metadata: { position: 2, href: 'setup-3d.html', buttonLabel: 'Thiết kế 3D' } },
        { contentKey: 'home.banner.1', contentType: 'banner', title: 'Banner thứ nhất', body: 'Mô tả một', mediaUrl: 'images/banner-one.jpg', metadata: { position: 1, href: 'products.html', buttonLabel: 'Xem sản phẩm' } },
      ] : path === 'contents' && response.path.includes('contentType=video') ? [
        { contentKey: 'home.video.community', contentType: 'video', title: 'Video cộng đồng mới', mediaUrl: 'Videos/community.mp4', metadata: { position: 'home-community' } },
        { contentKey: 'news.video.feature', contentType: 'video', title: 'Video nổi bật tin tức', mediaUrl: 'Videos/news-feature.mp4', metadata: { position: 'news-feature' } },
      ] : [];
      return { success: true, data };
    },
  },
});
vm.runInContext(source, context);
await context.GocDeskContent.ready;

assert.deepEqual(requests.sort(), [
  'contents?contentType=banner&limit=100',
  'contents?contentType=faq&limit=100',
  'contents?contentType=video&limit=100',
].sort());
assert.equal(notices.length, 0, 'Published CMS content is optional when the static page fallback is present');
assert.equal(slides[0].heading.textContent, 'Banner thứ nhất');
assert.equal(slides[0].hidden, false);
assert.equal(slides[0].body.textContent, 'Mô tả một');
assert.equal(slides[0].link.href, 'products.html');
assert.equal(slides[0].button.textContent, 'Xem sản phẩm');
assert.equal(slides[1].heading.textContent, 'Banner thứ hai');
assert.equal(slides[1].hidden, false);
assert.equal(slides[2].hidden, true, 'Unconfigured static promotions do not remain beside published CMS banners');
assert.deepEqual(dots.map((dot) => dot.hidden), [false, false, true]);
assert.equal(slides[0].image.src, 'images/banner-one.jpg');
assert.equal(videos[0].sourceNode.src, 'Videos/community.mp4');
assert.equal(videos[0].sourceNode.type, 'video/mp4');
assert.equal(videos[0].hidden, false);
assert.equal(videos[1].hidden, false);
assert.equal(videos[0].attributes['aria-label'], 'Video cộng đồng mới');
assert.equal(videos[0].loads, 1);
assert.equal(context.GocDeskContent.safeMediaUrl('images/banner.png'), 'images/banner.png');
assert.equal(context.GocDeskContent.safeMediaUrl('https://cdn.example.test/banner.png'), 'https://cdn.example.test/banner.png');
assert.equal(context.GocDeskContent.safeMediaUrl('javascript:alert(1)'), 'images/hero-laptop-expanded.png');
assert.equal(context.GocDeskContent.safeMediaUrl('images/../backend.md'), 'images/hero-laptop-expanded.png');
assert.equal(context.GocDeskContent.safePageHref('account.html#register'), 'account.html#register');
assert.equal(context.GocDeskContent.safePageHref('javascript:alert(1)'), 'products.html');

const emptyPageRequests = [];
const emptyPage = vm.createContext({
  document: {
    querySelector: () => null,
    querySelectorAll: () => [],
  },
  URL,
  GocDeskApi: { request(path) { emptyPageRequests.push(path); } },
});
vm.runInContext(source, emptyPage);
await emptyPage.GocDeskContent.ready;
assert.deepEqual(emptyPageRequests, [], 'Pages without CMS slots must not request unrelated content types');
console.log('Passed: slot-specific CMS requests, banner/video placement, static fallback, and safe media URLs and links.');
