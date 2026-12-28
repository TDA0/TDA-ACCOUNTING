// The categories in a form's list.

/* `kept` is the category of the item being edited: it stays on offer after it was
   deleted from the categories, so saving never moves the item to another one. */
export function fillCategories(select, categories, { chosen, kept } = {}){
  const names = kept && !categories.includes(kept) ? [...categories, kept] : categories;
  select.replaceChildren(...names.map(name => {
    const option = new Option(name, name);
    option.dataset.saved = '';
    return option;
  }));
  if(names.includes(chosen)) select.value = chosen;
}
