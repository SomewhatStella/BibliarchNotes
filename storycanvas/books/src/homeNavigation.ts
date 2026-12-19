/** Switch back to the site's usual palette as the last of the sky passes the header. */
export function watchHomeNavigation() {
  const header = document.querySelector('.site-navigation');
  const hero = document.querySelector('.welcome-home .oc-hero');
  if (!header || !hero) return;

  const observer = new IntersectionObserver(([entry]) => {
    header.toggleAttribute('data-past-hero', !entry.isIntersecting);
  }, { root: hero.closest('.welcome-home'), rootMargin: '-108px 0px 0px' });
  observer.observe(hero);
  return () => {
    observer.disconnect();
    header.removeAttribute('data-past-hero');
  };
}
