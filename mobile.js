(() => {
  const phone = matchMedia('(max-width: 760px)');
  const root = document.getElementById('app');
  const observer = new MutationObserver(update);

  function update() {
    const search = root.querySelector('#globalSearch');
    if (search && !search.parentNode.querySelector('.phone-clear')) {
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'phone-clear';
      clear.setAttribute('aria-label','Закрыть поиск');
      clear.textContent = '×';
      clear.onpointerdown = event => event.preventDefault();
      clear.onclick = () => {
        search.value = '';
        search.dispatchEvent(new Event('input',{bubbles:true}));
        search.blur();
        clear.blur();
      };
      search.after(clear);
    }
    const tabs = root.querySelector('.settings-tabs');
    if (tabs && !tabs.previousElementSibling?.matches('.phone-settings')) {
      const picker = document.createElement('select');
      picker.className = 'phone-settings';
      picker.setAttribute('aria-label', 'Раздел настроек');
      const buttons = [...tabs.querySelectorAll('button[data-settings-tab]')];
      if (buttons.length) {
        buttons.forEach((button, index) => {
          const option = new Option(button.textContent, index);
          option.selected = button.classList.contains('active');
          option.disabled = button.disabled;
          picker.add(option);
        });
        picker.onchange = () => buttons[picker.value].click();
        tabs.before(picker);
      }
    }
    for (const row of root.querySelectorAll('[data-distribution-row]')) {
      const headings = row.closest('table')?.tHead?.rows[0]?.cells;
      if (!headings) continue;
      for (const cell of row.querySelectorAll('td')) {
        cell.dataset.phoneLabel = headings[cell.cellIndex]?.textContent || '';
      }
    }
  }

  function enable() {
    observer.disconnect();
    if (phone.matches) {
      update();
      observer.observe(root, {childList:true, subtree:true});
    } else {
      root.querySelectorAll('.phone-settings,.phone-clear').forEach(el => el.remove());
      root.querySelectorAll('[data-phone-label]').forEach(el => delete el.dataset.phoneLabel);
    }
  }
  phone.addEventListener('change', enable);
  if (phone.matches) enable();
})();
