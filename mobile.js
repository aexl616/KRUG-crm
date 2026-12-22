(() => {
  const phone = matchMedia('(max-width: 760px)');
  const root = document.getElementById('app');
  const observer = new MutationObserver(update);

  function mountQuickActions() {
    const nav = root.querySelector('.krug-mobile-tabs');
    const calendar = nav?.querySelector('[data-view="calendar"]');
    if (!calendar || nav.querySelector('.phone-add')) return;
    // Use the same entry points (including role checks) as the sidebar.
    const booking = root.querySelector('.krug-sidebar [data-action="openBookingModal"]');
    const sale = root.querySelector('.krug-sidebar [data-krug-sale="new"]');
    if (!booking && !sale) return;
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'phone-add';
    add.setAttribute('aria-label','Быстрые действия');
    add.setAttribute('aria-haspopup','dialog');
    add.setAttribute('aria-expanded','false');
    add.setAttribute('aria-controls','phone-actions');
    const dialog = document.createElement('dialog');
    dialog.id = 'phone-actions';
    dialog.setAttribute('aria-label','Быстрые действия');
    function action(label, target, symbol) {
      if (!target) return;
      const button = document.createElement('button');
      button.type = 'button';
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden','true');
      icon.textContent = symbol;
      button.append(icon, label);
      button.onclick = () => {
        dialog.close();
        if (target.isConnected) target.click();
      };
      dialog.append(button);
    }
    action('Добавить запись', booking, '▦');
    action('Добавить продажу', sale, '₽');
    add.onclick = () => {
      dialog.showModal();
      add.setAttribute('aria-expanded','true');
    };
    dialog.onclose = () => add.setAttribute('aria-expanded','false');
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right ||
          event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    };
    calendar.after(add);
    nav.after(dialog);
  }

  function update() {
    mountQuickActions();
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
      root.querySelector('#phone-actions[open]')?.close();
      root.querySelectorAll('.phone-settings,.phone-clear,.phone-add,#phone-actions').forEach(el => el.remove());
      root.querySelectorAll('[data-phone-label]').forEach(el => delete el.dataset.phoneLabel);
    }
  }
  phone.addEventListener('change', enable);
  if (phone.matches) enable();
})();
