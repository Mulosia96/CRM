import { permanentRedirect } from 'next/navigation'

// The catalogue became the section Prodotti (plan tappa 10, Task 4).
export default function CatalogPage() {
  permanentRedirect('/prodotti')
}
