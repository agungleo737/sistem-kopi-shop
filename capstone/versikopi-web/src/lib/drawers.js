// Samakan batas ini dengan tata letak panel di styles.css.
const drawerWidths = { sidebar: 900, cart: 1060 };

export function watchDrawer(name, setOpen) {
  if (typeof window === 'undefined' || !window.matchMedia) return;

  const screen = window.matchMedia(`(max-width: ${drawerWidths[name]}px)`);
  const closeOnDesktop = (event) => {
    if (!event.matches) setOpen(false);
  };

  screen.addEventListener('change', closeOnDesktop);
  return () => screen.removeEventListener('change', closeOnDesktop);
}
