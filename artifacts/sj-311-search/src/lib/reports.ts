export const REPORTS = [
  { id: "SJ-1001", date: "2026-01-12", location: "123 Main St", issue: "illegal dumping furniture and mattresses", status: "resolved" },
  { id: "SJ-1042", date: "2026-02-28", location: "123 Main St", issue: "construction debris and paint cans", status: "unresolved" },
  { id: "SJ-1078", date: "2026-03-05", location: "456 Oak Ave", issue: "abandoned vehicle blocking alley", status: "in progress" },
  { id: "SJ-1091", date: "2026-03-14", location: "789 Elm St", issue: "graffiti on retaining wall", status: "resolved" },
  { id: "SJ-1103", date: "2026-03-21", location: "123 Main St", issue: "old tires and appliances dumped overnight", status: "unresolved" },
  { id: "SJ-1112", date: "2026-03-28", location: "321 Pine Rd", issue: "blocked bike lane construction debris", status: "resolved" },
  { id: "SJ-1125", date: "2026-04-02", location: "654 Cedar Blvd", issue: "illegal food vendor waste dumped on sidewalk", status: "in progress" },
  { id: "SJ-1134", date: "2026-04-09", location: "456 Oak Ave", issue: "second abandoned vehicle same alley as SJ-1078", status: "unresolved" },
];

export type Report = typeof REPORTS[0];
