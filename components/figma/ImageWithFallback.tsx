import React, { useState } from 'react'
import { isVideoSrc } from '../../utils/videoPoster'
import { VideoPoster } from '../VideoPoster'

const ERROR_IMG_SRC =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODgiIGhlaWdodD0iODgiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgc3Ryb2tlPSIjMDAwIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBvcGFjaXR5PSIuMyIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIzLjciPjxyZWN0IHg9IjE2IiB5PSIxNiIgd2lkdGg9IjU2IiBoZWlnaHQ9IjU2IiByeD0iNiIvPjxwYXRoIGQ9Im0xNiA1OCAxNi0xOCAzMiAzMiIvPjxjaXJjbGUgY3g9IjUzIiBjeT0iMzUiIHI9IjciLz48L3N2Zz4KCg=='

interface ImageWithFallbackProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallback?: React.ReactNode;
}

export function ImageWithFallback(props: ImageWithFallbackProps) {
  const [didError, setDidError] = useState(false)

  const handleError = () => {
    setDidError(true)
  }

  const { src, alt, style, className, fallback, ...rest } = props

  // Treat an empty/missing src as an error: browsers show a native broken-image
  // icon for <img src=""> without firing onError, so we surface the fallback here.
  const isEmptySrc = !src || (typeof src === 'string' && src.trim() === '')

  // A video URL (a moment video in the Media panel / Media page, Deepak 25 Nov 2026): its poster, else its first
  // frame — never <img src=video> (a broken image).
  if (!didError && !isEmptySrc && isVideoSrc(src)) {
    return (
      <VideoPoster
        src={src as string}
        alt={alt}
        className={className}
        style={style}
        onClick={rest.onClick as React.MouseEventHandler<HTMLElement> | undefined}
        onFail={handleError}
      />
    )
  }

  return (didError || isEmptySrc) ? (
    fallback ? (
      <>{fallback}</>
    ) : (
      <div
        className={`inline-block bg-gray-100 text-center align-middle ${className ?? ''}`}
        style={style}
      >
        <div className="flex items-center justify-center w-full h-full">
          <img src={ERROR_IMG_SRC} alt="Error loading image" {...rest} data-original-url={src} />
        </div>
      </div>
    )
  ) : (
    <img src={src} alt={alt} className={className} style={style} {...rest} onError={handleError} />
  )
}
