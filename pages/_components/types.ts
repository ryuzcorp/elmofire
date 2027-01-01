export interface BludPageProps {
  title: string;
  version: string;
  description: string;
  url: string;
  root: string;
  repository: string;
  guides: { title: string; href: string; group: string; summary: string }[];
  namespaces: { name: string; href: string; summary: string }[];
  examples: { name: string; href: string; summary: string }[];
}
