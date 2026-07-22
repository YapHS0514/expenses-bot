'use client'

import Modal from '@/components/Modal'
import AddExpenseForm from '@/components/AddExpenseForm'

interface Props {
  open: boolean
  onClose: () => void
}

/** "Add expense" capture flow in a centered modal. Closes on success or cancel. */
export default function AddExpenseModal({ open, onClose }: Props) {
  return (
    <Modal open={open} title="Add expense" onClose={onClose}>
      <AddExpenseForm onSuccess={onClose} onCancel={onClose} />
    </Modal>
  )
}
