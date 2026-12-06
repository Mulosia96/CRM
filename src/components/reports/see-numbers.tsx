import Link from 'next/link'
import { Button } from '@/components/ui/button'

/** "Vedi i numeri" (plan tappa 12, Task 5): the ready-made dashboard kept to one thing (an event, a list…). */
export function SeeNumbers({ template, param, value, size = 'default' }: { template: string; param: string; value: string; size?: 'default' | 'sm' }) {
  return (
    <Button
      variant="outline"
      size={size}
      nativeButton={false}
      aria-label={`Vedi i numeri: ${value}`}
      render={<Link href={`/report/pronti/${template}?${param}=${encodeURIComponent(value)}`} />}
    >
      Vedi i numeri
    </Button>
  )
}
