(() => {
  const button = document.getElementById('another-title')
  if (!button) return

  button.addEventListener('click', () => {
    const url = new URL(window.location.href)
    url.searchParams.set('seed', Math.random().toString(36).slice(2, 8))
    window.location.href = url.toString()
  })
})()
