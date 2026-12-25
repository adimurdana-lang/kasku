import { useRef } from 'react'

export function useSlideDirection(index: number): 'kasku-slide-next' | 'kasku-slide-prev' {
  const stateRef = useRef<{ prev: number; dir: 'kasku-slide-next' | 'kasku-slide-prev' }>({
    prev: index,
    dir: 'kasku-slide-next',
  })

  if (index !== stateRef.current.prev) {
    stateRef.current = {
      prev: index,
      dir: index > stateRef.current.prev ? 'kasku-slide-next' : 'kasku-slide-prev',
    }
  }

  return stateRef.current.dir
}
