// "Tell a friend" links. Each carries ?s=<channel> so the daily count can say how people arrived (lib/hello.ts).
// They are plain links: nothing from these apps loads until someone taps one.
export function shareLinks(base: string, text: string) {
  const u = (s: string) => encodeURIComponent(`${base}?s=${s}`);
  const t = encodeURIComponent(text);
  return {
    whatsapp: `https://wa.me/?text=${t}%20${u('whatsapp')}`,
    telegram: `https://t.me/share/url?url=${u('telegram')}&text=${t}`,
    messenger: `fb-messenger://share/?link=${u('messenger')}`,
    x: `https://x.com/intent/post?text=${t}&url=${u('x')}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u('facebook')}`,
    share: `${base}?s=share`,
  };
}
