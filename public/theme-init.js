// Sets the theme before the first paint. External file because the CSP blocks inline scripts.
// Dark is the default; light only when the user picked it.
(function () {
  var theme = 'dark'
  try { if (localStorage.getItem('prism.theme') === 'light') theme = 'light' } catch (error) { /* storage blocked: stay dark */ }
  document.documentElement.setAttribute('data-theme', theme)
})()
