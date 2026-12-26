// The docs page behind each help link, shared by the bars and the app's header.

var DOCS = 'https://shop.prunery.io/trellis/'

export function docsFor(route) {
  return route === 'pergola' ? { label: 'Pergola help', url: DOCS + 'pergola' } : { label: 'Trellis help', url: DOCS }
}
