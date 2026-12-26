import { Star } from 'lucide-react'
import type { RatingSummary } from './reviewTypes'
import './rating.css'

export function Rating({ summary }: { summary: RatingSummary }) {
  const { average, count } = summary
  return <span className="game-rating">
    <Star aria-hidden="true" fill={count ? 'currentColor' : 'none'}/>
    {average === null ? 'No ratings yet' : <>
      <strong>{average.toFixed(1)}</strong> · {count.toLocaleString()} {count === 1 ? 'rating' : 'ratings'}
    </>}
  </span>
}
