import {createStockDetailLink} from './stock-jump-v940.mjs';

// Every caller supplies the verified row already rendered in its own panel.
// This module adds navigation only; it does not fetch or rank stocks.
export function appendChipsStockLink(parent,{code,name}){
  const label=String(code)+' '+String(name);
  const document=parent.ownerDocument;
  const link=/^[1-9]\d{3}$/.test(code)?createStockDetailLink(document,code):null;
  const element=link??document.createElement('span');
  element.textContent=label;
  if(link){
    element.dataset.chipsStockLink=code;
    element.setAttribute('aria-label','查最新個股研究 '+label);
  }
  parent.append(element);
  return element;
}
