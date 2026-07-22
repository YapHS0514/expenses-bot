'use client'

import Modal from '@/components/Modal'
import EditExpenseLoader from '@/components/EditExpenseLoader'

interface Props {
  /** The expense's short id; when non-null the modal is open and loads that row. */
  shortId: string | null
  onClose: () => void
}

/** Edit an existing expense in a centered modal. Fetches by id on open. */
export default function EditExpenseModal({ shortId, onClose }: Props) {
  return (
    <Modal open={shortId !== null} title="Edit expense" onClose={onClose}>
      {shortId !== null && (
        <EditExpenseLoader shortId={shortId} onSuccess={onClose} onCancel={onClose} />
      )}
    </Modal>
  )
}
