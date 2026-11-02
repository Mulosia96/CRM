import Link from 'next/link'

export type TodoItem = { key: string; label: string; action: string; href: string }

/** "Da fare oggi": one row per thing to do, each opening the page where it gets done. */
export function TodoList({ items }: { items: TodoItem[] }) {
  if (items.length === 0) return <p className="py-2 text-sm text-muted-foreground">Niente da fare per ora: tutto in ordine.</p>
  return (
    <ul className="divide-y">
      {items.map(item => (
        <li key={item.key}>
          <Link
            href={item.href}
            className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex-1">{item.label}</span>
            <span className="font-semibold text-primary">{item.action}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
