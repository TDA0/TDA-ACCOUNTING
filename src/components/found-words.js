// Marks the words that were searched for, without changing the text itself, so a page in
// another language is still translated. Older browsers show the list without the marks.
const NAME = 'found';

/* Marks every place in these elements that holds the words. No words: no marks. */
export function markFound(elements, words){
  if(!globalThis.CSS?.highlights) return;
  CSS.highlights.delete(NAME);
  if(!words) return;
  const ranges = [];
  for(const el of elements){
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while(texts.nextNode()){
      const node = texts.currentNode, text = node.data.toLowerCase();
      if(text.length !== node.data.length) continue; // letters that change length would shift the mark
      for(let at = text.indexOf(words); at >= 0; at = text.indexOf(words, at + words.length)){
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + words.length);
        ranges.push(range);
      }
    }
  }
  if(ranges.length) CSS.highlights.set(NAME, new Highlight(...ranges));
}
