export const studio = '/oc-studio/index.html';
export const workspaces = [
  {id: 'notes', label: 'Notes', href: '/notes/dashboard'},
  {id: 'books', label: 'Books', href: '/books'},
  {id: 'oc', label: 'Activities', href: studio + '#/studios'},
] as const;
