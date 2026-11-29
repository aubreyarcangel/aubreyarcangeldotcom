
const VIDEO_ID = 'dQw4w9WgXcQ'

export function MediaPlayer() {
  return (
    <div className='media' data-autofocus tabIndex={-1}>
      <div className='media-screen'>
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1`}
          title='never_gonna.avi'
          allow='autoplay; encrypted-media'
          referrerPolicy='strict-origin-when-cross-origin'
          allowFullScreen
        />
      </div>
      <div className='statusbar'>
        <span>
          <a
            href={`https://www.youtube.com/watch?v=${VIDEO_ID}`}
            target='_blank'
            rel='noopener noreferrer'
          >
            Open on YouTube
          </a>
        </span>
      </div>
    </div>
  )
}
