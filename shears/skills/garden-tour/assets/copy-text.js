// Copies text and says whether it worked. Some frames refuse the clipboard API, and there the
// older command still works inside a click.
const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const holder = document.createElement('textarea');
    holder.value = text;
    holder.style.position = 'fixed';
    holder.style.opacity = 0;
    const within = document.querySelector('dialog[open]') || document.body;
    within.append(holder);
    holder.select();
    const copied = document.execCommand('copy');
    holder.remove();
    return copied;
  }
};
