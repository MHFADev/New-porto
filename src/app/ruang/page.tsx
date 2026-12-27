import type { Metadata } from 'next';
import StudioRoom from '@/components/StudioRoom';

export const metadata: Metadata = {
  title: 'Studio Lab — M. Hilmi F.A.',
  description:
    'Satu ruangan 3D interaktif: klik meja, rak server, papan sertifikat, dan pintu untuk membuka proyek, keahlian, sertifikat, dan kontak M. Hilmi F.A.',
  alternates: { canonical: '/ruang' },
};

/* Prototype route: the clean one-screen 3D room. Homepage untouched. */
export default function RuangPage() {
  return <StudioRoom />;
}
