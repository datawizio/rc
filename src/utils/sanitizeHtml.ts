import DOMPurify from "dompurify";

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
  "www.youtu.be"
]);

function isYouTubeUrl(value: string): boolean {
  try {
    const url = new URL(value, "https://placeholder.local");
    return YOUTUBE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function keepYouTubeIframes(node: Node, data: { tagName: string }) {
  if (data.tagName !== "iframe" || !(node instanceof Element)) {
    return;
  }

  const src = node.getAttribute("src") ?? "";
  if (!isYouTubeUrl(src)) {
    node.parentNode?.removeChild(node);
  }
}

const SANITIZE_CONFIG = {
  ADD_TAGS: ["iframe"],
  ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "referrerpolicy"]
};

export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty) {
    return "";
  }

  DOMPurify.addHook("uponSanitizeElement", keepYouTubeIframes);
  try {
    return DOMPurify.sanitize(dirty, SANITIZE_CONFIG);
  } finally {
    DOMPurify.removeHook("uponSanitizeElement", keepYouTubeIframes);
  }
}
