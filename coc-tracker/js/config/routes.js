// Route table. Add a screen = add one entry + one view module.
// `load` is lazy so each view is only fetched when first visited.

export const routes = [
  {
    id: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    title: 'Dashboard',
    icon: 'dashboard',
    load: () => import('../views/dashboard.js'),
  },
  {
    id: 'upgrades',
    path: '/upgrades',
    label: 'Upgrades',
    title: 'Upgrades',
    icon: 'upgrade',
    load: () => import('../views/upgrades.js'),
  },
  {
    id: 'settings',
    path: '/settings',
    label: 'Settings',
    title: 'Settings',
    icon: 'settings',
    load: () => import('../views/settings.js'),
  },
];
