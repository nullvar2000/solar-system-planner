import { ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}

// Portaled to <body> so modals escape the header's dark text-white context.
export function Modal({ title, onClose, children, wide }: Props) {
  return createPortal(
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 text-gray-900"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={`bg-white rounded-lg shadow-xl w-full ${
          wide ? 'max-w-2xl' : 'max-w-lg'
        } max-h-[85vh] flex flex-col m-4`}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-xl leading-none"
            aria-label={`Close ${title.toLowerCase()}`}
          >
            ×
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body
  )
}
