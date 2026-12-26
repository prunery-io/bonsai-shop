// The person's own system: which one it is, and handing it a file or a link to open.

export async function isWindows($) {
  return (await $.env.get('OS')) === 'Windows_NT'
}

// A path or a URL, in whatever the system opens it with
export async function openOutside($, target) {
  await $.process.run((await isWindows($)) ? ['rundll32', 'url.dll,FileProtocolHandler', target] : ['open', target])
}
