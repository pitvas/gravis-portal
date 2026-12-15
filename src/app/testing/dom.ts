// Помощники DOM-тестов страниц: действуем так же, как пользователь (ввод, клик), а не
// дёргаем методы компонента и не читаем его поля.

export function typeInto(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

export function visibleText(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

// Кнопка по видимой подписи (включая sr-only части): так же её находит и скринридер.
export function buttonByText(root: ParentNode, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) => visibleText(b).includes(text));
  if (!found) throw new Error(`Button "${text}" not found`);
  return found;
}

// Упрощённое доступное имя: текст без поддеревьев aria-hidden (иконок, «тикающих» подписей)
// или aria-label, если он есть.
export function accessibleName(el: Element): string {
  const label = el.getAttribute('aria-label');
  if (label) return label;
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? '');
    else if (node instanceof Element && node.getAttribute('aria-hidden') !== 'true') {
      node.childNodes.forEach(walk);
    }
  };
  el.childNodes.forEach(walk);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

// Видимая подпись без sr-only частей (для кнопок с «тикающей» подписью и скрытым именем).
export function visibleLabel(el: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? '');
    else if (node instanceof Element && !node.classList.contains('sr-only')) {
      node.childNodes.forEach(walk);
    }
  };
  el.childNodes.forEach(walk);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}
