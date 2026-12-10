// This standalone fixture has its own origin and uses only invented chats.
(() => {
  const chats = [
    {
      kind: 'local',
      hostId: 'local',
      id: 'local:release',
      title: 'Release checklist',
      path: '/local/release',
    },
    { kind: 'chatgpt', hostId: '', id: 'design', title: 'Design notes', path: '/c/design' },
    {
      kind: 'local',
      hostId: 'local',
      id: 'local:roadmap',
      title: 'Roadmap',
      path: '/local/roadmap',
    },
  ];
  const key = 'codex-desktop-mods/v1/data/rail-pins';
  if (localStorage.getItem(key) === null) {
    localStorage.setItem(key, JSON.stringify({ schema: 1, revision: 0, pins: chats.slice(0, 2) }));
  }
  const sidebar = document.querySelector('aside');
  document.querySelector('[data-sidebar-destination]').onclick = () => {
    sidebar.hidden = !sidebar.hidden;
  };
  const home = { id: 'preview-home', destinationId: 'builtin:home' };
  document.querySelector('[data-sidebar-destination]').__reactFiberFixture = {
    dependencies: {
      firstContext: {
        memoizedValue: {
          active: home,
          roots: [home],
          createRoot: (destinationId) => ({
            id: 'preview-root',
            destinationId,
          }),
          visit: (_destination, open) => open(),
        },
        next: {
          memoizedValue: {
            basename: '/',
            router: {
              navigate: (path) => {
                const chat = chats.find((item) => item.path === path);
                if (chat) select(chat);
              },
            },
          },
        },
      },
    },
  };
  function select(chat) {
    document.getElementById('title').textContent = chat.title;
    for (const row of document.getElementById('chats').children) {
      const active = row.dataset.path === chat.path;
      row.dataset.appActionSidebarThreadActive = String(active);
      if (active) row.firstElementChild.setAttribute('aria-current', 'page');
      else row.firstElementChild.removeAttribute('aria-current');
    }
  }
  for (const chat of chats) {
    const row = document.createElement('div');
    row.dataset.path = chat.path;
    if (chat.kind === 'local') {
      Object.assign(row.dataset, {
        appActionSidebarThreadRow: '',
        appActionSidebarThreadKind: chat.kind,
        appActionSidebarThreadHostId: chat.hostId,
        appActionSidebarThreadId: chat.id,
        appActionSidebarThreadTitle: chat.title,
      });
    } else row.dataset.sidebarChatgptConversationKey = 'chatgpt:conversation:' + chat.id;
    const link = document.createElement('a');
    link.href = chat.path;
    link.draggable = false;
    link.textContent = chat.title;
    link.onclick = (event) => {
      event.preventDefault();
      select(chat);
    };
    row.append(link);
    document.getElementById('chats').append(row);
  }
  select(chats[0]);
})();
