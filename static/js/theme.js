(() => {
  const root = document.documentElement
  const themeKey = 'awixel-theme'
  const accentKey = 'awixel-accent'
  const preference = window.matchMedia('(prefers-color-scheme: dark)')
  const accents = ['azure', 'indigo', 'teal']

  function read(key) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, value)
    } catch {
    }
  }

  const storedTheme = read(themeKey)
  const storedAccent = read(accentKey)
  const systemTheme = () => (preference.matches ? 'dark' : 'light')

  root.dataset.bsTheme =
    storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : systemTheme()

  if (accents.includes(storedAccent)) root.dataset.accent = storedAccent

  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('#theme-toggle')
    const label = document.querySelector('#theme-label')
    const select = document.querySelector('#accent-select')

    function applyTheme(theme) {
      root.dataset.bsTheme = theme
      if (label) label.textContent = theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'
    }

    applyTheme(root.dataset.bsTheme)

    if (toggle) {
      toggle.hidden = false
      toggle.addEventListener('click', () => {
        const next = root.dataset.bsTheme === 'dark' ? 'light' : 'dark'
        applyTheme(next)
        save(themeKey, next)
      })
    }

    if (select) {
      select.value = root.dataset.accent || 'azure'
      select.addEventListener('change', () => {
        root.dataset.accent = select.value
        save(accentKey, select.value)
      })
    }

    preference.addEventListener('change', () => {
      if (!read(themeKey)) applyTheme(systemTheme())
    })
  })
})()
