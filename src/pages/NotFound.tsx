import { useEffect } from 'react'
import { Link } from 'react-router-dom'

export default function NotFound() {
  useEffect(() => {
    const previous = document.title
    document.title = 'Page not found · The Block'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <main id="main" tabIndex={-1} className="page">
      <h1>Page not found</h1>
      <p>
        <Link to="/">Back to inventory</Link>
      </p>
    </main>
  )
}
