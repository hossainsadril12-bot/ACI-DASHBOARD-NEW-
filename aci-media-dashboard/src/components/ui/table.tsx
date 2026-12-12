// The shared table. No "use client" here: the plain parts come from table-parts.tsx (server-safe), so a server page
// renders them to plain thead, tbody and tr; only the stateful Table and its search pieces are client (table-root.tsx).
// Every import path in the app stays "@/components/ui/table".

export { Table, TableSearchField, TableSearchEmpty, withEmptyBody } from "./table-root"
export { PhoneMoreCellOnPhone } from "./phone-more-client"
export {
  PhoneMoreCell,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
} from "./table-parts"
