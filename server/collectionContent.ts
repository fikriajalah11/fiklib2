import fs from 'node:fs';

export interface CollectionSection {
  heading: string;
  body: string;
}

export interface RichCollectionContent {
  sections: CollectionSection[];
}

const RICH_CONTENT_BY_ID: Record<string, RichCollectionContent> = {
  'FL-2026-001': {
    sections: [
      {
        heading: 'Bab 1 — Pendahuluan & Latar Belakang Riset',
        body:
          'Pertumbuhan repositori institusional perguruan tinggi di Indonesia menghasilkan puluhan ribu dokumen ilmiah setiap tahun. Namun sistem pencarian kata kunci konvensional berbasis pencocokan leksikal sering gagal menangkap maksud semantik kueri pengguna ketika terdapat perbedaan istilah atau sinonim. Disertasi ini merancang arsitektur pencarian semantik hibrida yang menggabungkan indeks leksikal BM25 dengan vektor embedding transformer multibahasa untuk korpus akademik berbahasa Indonesia.',
      },
      {
        heading: 'Bab 2 — Arsitektur Model & Metodologi Pengindeksan',
        body:
          'Dokumen PDF diekstraksi berdasarkan struktur bagian—judul, abstrak, kata kunci, serta isi pokok—kemudian dipecah menjadi segmen semantik berukuran 256 token dengan tumpang tindih 40 token. Skor relevansi akhir dihitung melalui fusi timbal-balik peringkat (Reciprocal Rank Fusion) antara BM25 dan jarak kosinus vektor HNSW sehingga istilah spesifik seperti kode klasifikasi atau singkatan teknis tetap akurat.',
      },
      {
        heading: 'Bab 3 — Evaluasi Empiris & Kesimpulan',
        body:
          'Pengujian dilakukan terhadap 12.400 korpus abstrak skripsi, tesis, dan disertasi dengan 320 kueri uji yang divalidasi pustakawan. Hasil eksperimen membuktikan peningkatan Mean Reciprocal Rank (MRR@10) sebesar 28,4% dan Recall@20 sebesar 31,2% dibanding baseline TF-IDF, dengan latensi rata-rata di bawah 45 milidetik per kueri.',
      },
    ],
  },
  'FL-2026-002': {
    sections: [
      {
        heading: 'Bab 1 — Urgensi Skrining Retinopati Diabetik',
        body:
          'Retinopati diabetik merupakan salah satu penyebab utama gangguan penglihatan pada penderita diabetes melitus. Keterbatasan dokter spesialis mata di fasilitas layanan primer menuntut hadirnya sistem skrining otomatis yang ringan dan dapat dijalankan langsung pada perangkat fundus portabel tanpa koneksi server berat.',
      },
      {
        heading: 'Bab 2 — Optimasi MobileViT & Augmentasi Citra Fundus',
        body:
          'Penelitian ini menerapkan pra-pemrosesan CLAHE untuk menormalkan pencahayaan pembuluh darah retina, diikuti pelatihan model MobileViT dengan mekanisme atensi lokal-global dan kuantisasi INT8 pasca-pelatihan. Dataset dikelompokkan ke dalam lima kelas derajat keparahan dari No DR hingga Proliferative DR.',
      },
      {
        heading: 'Bab 3 — Hasil Validasi & Kesimpulan',
        body:
          'Validasi silang 5-fold menghasilkan akurasi 94,2% dengan skor Quadratic Weighted Kappa sebesar 0,91 dan waktu inferensi rata-rata 38 milidetik per citra pada perangkat edge berdaya rendah, membuktikan kelayakan implementasi di puskesmas dan klinik daerah.',
      },
    ],
  },
  'FL-2025-003': {
    sections: [
      {
        heading: 'Bagian 1 — Dinamika Pembiayaan Mikro Syariah',
        body:
          'Transformasi layanan keuangan digital membuka akses permodalan yang lebih luas bagi pelaku usaha mikro, kecil, dan menengah (UMKM). Artikel ini meneliti dampak adopsi aplikasi pencatatan kas digital dan akad murabahah berbasis platform terhadap efisiensi operasional 340 koperasi syariah di Indonesia selama 2021 hingga 2025.',
      },
      {
        heading: 'Bagian 2 — Analisis Data Panel & Ketahanan Likuiditas',
        body:
          'Dengan metode regresi data panel fixed-effect, studi menemukan bahwa lembaga keuangan mikro syariah yang mengintegrasikan skoring arus kas digital mencatat penurunan rasio pembiayaan bermasalah (NPF) sebesar 1,8 poin persentase dan menjaga rasio kecukupan likuiditas di atas ambang kehati-hatian.',
      },
      {
        heading: 'Bagian 3 — Implikasi Kebijakan',
        body:
          'Rekomendasi utama mencakup penguatan literasi keuangan digital pengelola koperasi, standarisasi pelaporan akad elektronik, serta kolaborasi dengan inkubator bisnis kampus untuk pendampingan UMKM binaan.',
      },
    ],
  },
  'FL-2025-004': {
    sections: [
      {
        heading: 'Bab 1 — Tantangan Kenyamanan Termal Perpustakaan Tropis',
        body:
          'Gedung perpustakaan kampus di wilayah beriklim tropis lembap menghadapi beban pendinginan tinggi akibat radiasi matahari langsung dan kelembapan relatif di atas 75 persen. Fasad kisi kayu sekunder dan bukaan ventilasi silang menjadi strategi pasif untuk menekan konsumsi energi pendingin ruangan.',
      },
      {
        heading: 'Bab 2 — Simulasi CFD & Pengukuran Lapangan',
        body:
          'Pengukuran suhu bola kering, kecepatan angin dalam ruang, dan kelembapan dilakukan pada tiga lantai ruang baca selama musim kemarau dan penghujan, kemudian dikalibrasi dengan simulasi dinamika fluida komputasional (CFD) untuk menguji variasi kemiringan bilah kisi 30, 45, dan 60 derajat.',
      },
      {
        heading: 'Bab 3 — Temuan Desain Optimal',
        body:
          'Sudut kisi 45 derajat yang dipadukan dengan rasio bukaan ventilasi silang minimal 18% luas dinding mampu menurunkan suhu operatif ruang baca hingga 2,6 derajat Celsius serta menjaga pencahayaan alami di kisaran ideal 300 hingga 450 lux tanpa silau berlebih.',
      },
    ],
  },
  'FL-2026-005': {
    sections: [
      {
        heading: 'Bab 1 — Kerangka Regulasi Perlindungan Data Akademik',
        body:
          'Kebijakan Open Science mendorong keterbukaan publikasi, dataset penelitian, dan metadata OAI-PMH. Namun data responden penelitian klinis, psikologi, dan sosial memuat atribut sensitif yang tunduk pada Undang-Undang Pelindungan Data Pribadi sehingga memerlukan prosedur de-identifikasi sebelum disimpan ke repositori.',
      },
      {
        heading: 'Bab 2 — Teknik Anonimisasi & Tata Kelola Repositori',
        body:
          'Laporan ini merumuskan protokol k-anonymity dan pseudonymisasi bertingkat bagi arsip riset perguruan tinggi, lengkap dengan alur persetujuan etik (informed consent) serta klasifikasi tingkat akses: Terbuka Penuh, Embargo Terjadwal, dan Akses Terkendali.',
      },
      {
        heading: 'Bab 3 — Rekomendasi Implementasi Institusi',
        body:
          'Perguruan tinggi disarankan membentuk unit kurasi data riset bersama UPT Perpustakaan dan LPPM untuk mengaudit metadata Dublin Core sebelum dipanen oleh jaringan repositori nasional.',
      },
    ],
  },
  'FL-2024-006': {
    sections: [
      {
        heading: 'Bagian 1 — Standar 15 Elemen Dublin Core di FikLib',
        body:
          'Pedoman ini menetapkan tata cara pengisian elemen wajib Dublin Core (ISO 15836) meliputi Title, Creator, Subject, Description, Publisher, Date, Type, Format, Identifier, Source, Language, Coverage, dan Rights agar seluruh koleksi FikLib dapat dipertukarkan lintas sistem perpustakaan digital.',
      },
      {
        heading: 'Bagian 2 — Konvensi Penamaan & Preservasi Berjangka Panjang',
        body:
          'Seluruh berkas naskah elektronik diwajibkan berformat PDF standar dengan font tertanam, resolusi gambar minimal 150 dpi, dan pemeriksaan integritas berkas sebelum masuk tahap publikasi kurator.',
      },
    ],
  },
  'FL-2026-007': {
    sections: [
      {
        heading: 'Bagian 1 — Pemantauan Kualitas Udara Kampus Berbasis IoT',
        body:
          'Sensor partikulat PM2.5, CO2, dan suhu yang tersebar di area kampus mengirimkan paket data berkala melalui jaringan LoRaWAN. Penjadwalan komputasi tepi diperlukan untuk menyeimbangkan konsumsi baterai node sensor dengan ketepatan pembaruan dashboard lingkungan real-time.',
      },
      {
        heading: 'Bagian 2 — Algoritma Penjadwalan Adaptif & Hasil Uji',
        body:
          'Dengan mengalihkan agregasi data dan deteksi anomali ke gateway tepi secara adaptif berdasarkan fluktuasi polutan, konsumsi energi node berkurang 34% sementara akurasi peringatan dini kualitas udara tetap terjaga di atas 97%.',
      },
    ],
  },
  'BK-2025-101': {
    sections: [
      {
        heading: 'Bab 1 — Evolusi Sistem Informasi Perpustakaan Modern',
        body:
          'Perpustakaan perguruan tinggi masa kini bertransformasi dari sekadar tempat penyimpanan buku cetak menjadi pusat pengetahuan hibrida yang mengelola koleksi fisik, arsip digital, layanan sirkulasi otomatis, serta akses inklusif bagi seluruh sivitas akademika.',
      },
      {
        heading: 'Bab 2 — Katalogisasi Dublin Core, MARC21, & Klasifikasi DDC',
        body:
          'Bab ini menguraikan teknik penentuan nomor panggil berbasis Dewey Decimal Classification (DDC), pemetaan field bibliografi MARC21 ke skema Dublin Core 15 elemen, serta penataan lokasi rak agar pemustaka dan pustakawan dapat menemukan koleksi dalam hitungan detik.',
      },
      {
        heading: 'Bab 3 — Manajemen Sirkulasi, Peminjaman, & Preservasi Koleksi',
        body:
          'Membahas kebijakan durasi peminjaman, perpanjangan, penanganan keterlambatan secara transparan, audit kondisi fisik buku saat pengembalian, serta digitalisasi edisi baca agar koleksi tetap terjaga untuk generasi pembelajar berikutnya.',
      },
    ],
  },
  'BK-2025-102': {
    sections: [
      {
        heading: 'Bab 1 — Fondasi Pembelajaran Mesin untuk Riset Akademik',
        body:
          'Pembelajaran mesin memungkinkan peneliti memodelkan pola kompleks pada dataset eksperimen maupun survei. Buku ini memulai pembahasan dari eksplorasi data, pemisahan data latih dan uji, hingga pencegahan kebocoran data (data leakage).',
      },
      {
        heading: 'Bab 2 — Regresi, Klasifikasi, & Jaringan Saraf Tiruan',
        body:
          'Mengulas secara sistematis regresi linear teraturisasi, pohon keputusan, Random Forest, Support Vector Machine, dan pengantar jaringan saraf tiruan dengan contoh implementasi Python menggunakan scikit-learn dan PyTorch.',
      },
      {
        heading: 'Bab 3 — Evaluasi Model & Reproduksibilitas Penelitian',
        body:
          'Menjelaskan metrik precision, recall, F1-score, kurva ROC-AUC, validasi silang, serta praktik terbaik dokumentasi eksperimen agar hasil analisis data akademik dapat direproduksi secara ilmiah.',
      },
    ],
  },
  'BK-2024-103': {
    sections: [
      {
        heading: 'Bab 1 — Teori Ekonomi Kelembagaan & Tata Kelola',
        body:
          'Ekonomi kelembagaan menyoroti bagaimana aturan formal, norma sosial, dan struktur insentif membentuk kinerja pasar dan lembaga keuangan. Buku ini mengaitkan kerangka transaksi dan tata kelola tersebut dengan sistem keuangan syariah di Asia Tenggara.',
      },
      {
        heading: 'Bab 2 — Instrumen Fiskal Berkelanjutan & Digitalisasi UMKM',
        body:
          'Mengupas peran sukuk hijau, wakaf produktif, serta pembiayaan inklusif berbasis teknologi finansial dalam memperkuat permodalan usaha kecil dan mengurangi kesenjangan akses kredit di tingkat daerah.',
      },
    ],
  },
  'BK-2024-104': {
    sections: [
      {
        heading: 'Bab 1 — Prinsip Arsitektur Tropis Lembap',
        body:
          'Bangunan publik dan perpustakaan di iklim tropis perlu mengutamakan orientasi fasad terhadap lintasan matahari, kedalaman ruang terhadap cahaya alami, serta strategi peneduhan eksterior untuk mengurangi panas berlebih.',
      },
      {
        heading: 'Bab 2 — Pencahayaan Alami & Penghawaan Pasif Ruang Baca',
        body:
          'Memaparkan perhitungan light shelf, clerestory, cerobong termal, dan pemilihan material rendah emisi termal sehingga ruang baca tetap terang merata, nyaman secara akustik, dan hemat energi sepanjang hari.',
      },
    ],
  },
  'EB-2026-201': {
    sections: [
      {
        heading: 'Bab 1 — Paradigma Penelitian Hukum Normatif & Empiris',
        body:
          'Penelitian hukum modern memadukan telaah peraturan perundang-undangan dan doktrin hukum (normatif) dengan pengamatan implementasi regulasi di masyarakat dan industri teknologi (empiris).',
      },
      {
        heading: 'Bab 2 — Kepatuhan Perlindungan Data Pribadi & Etika Riset Digital',
        body:
          'Membahas kewajiban pengendali data, dasar pemrosesan yang sah, hak subjek data, penilaian dampak perlindungan data (DPIA), serta pedoman etika pengumpulan data daring untuk tugas akhir dan publikasi ilmiah.',
      },
      {
        heading: 'Bab 3 — Teknik Penyusunan Argumentasi & Sitasi Hukum',
        body:
          'Memberikan panduan praktis menyusun isu hukum, menelaah putusan pengadilan, serta merumuskan kesimpulan preskriptif yang runtut dan siap diuji dalam sidang akademik.',
      },
    ],
  },
};

export function getRichCollectionSections(params: {
  id: string;
  title: string;
  docType: string;
  description: string;
  authors?: string[];
  keywords?: string;
}): CollectionSection[] {
  const mapped = RICH_CONTENT_BY_ID[params.id];
  if (mapped) return mapped.sections;

  const authorText = params.authors?.length ? params.authors.join(', ') : 'Penulis FikLib';
  const kwText = params.keywords ? ` Kata kunci utama mencakup ${params.keywords}.` : '';

  return [
    {
      heading: 'Bagian 1 — Pengantar & Fokus Kajian',
      body: `${params.title} merupakan koleksi kategori ${params.docType} yang ditulis oleh ${authorText} dan dikurasi dalam Perpustakaan Digital FikLib. ${params.description}${kwText}`,
    },
    {
      heading: 'Bagian 2 — Ringkasan Metodologi & Poin Akademik',
      body: `Pembahasan dalam naskah ini disusun untuk mendukung penelusuran literatur, sitasi ilmiah berstandar Dublin Core, serta akses membaca inklusif bagi sivitas akademika maupun peneliti umum.`,
    },
  ];
}

export function buildCollectionReadingText(params: {
  id: string;
  title: string;
  docType: string;
  authors: string[];
  year: number;
  publisher: string;
  description: string;
  keywords?: string;
  mode: 'abstract' | 'content' | 'both';
}): string {
  const authorText = params.authors.length ? params.authors.join(', ') : 'Tim Penulis FikLib';
  const sections = getRichCollectionSections({
    id: params.id,
    title: params.title,
    docType: params.docType,
    description: params.description,
    authors: params.authors,
    keywords: params.keywords,
  });

  const parts: string[] = [];
  parts.push(`${params.docType}: ${params.title}. Karya oleh ${authorText}, diterbitkan oleh ${params.publisher} tahun ${params.year}.`);

  if (params.mode === 'abstract' || params.mode === 'both') {
    parts.push(`Bagian Abstrak dan Ringkasan. ${params.description}`);
  }

  if (params.mode === 'content' || params.mode === 'both') {
    parts.push('Bagian Isi Koleksi.');
    for (const sec of sections) {
      parts.push(`${sec.heading}. ${sec.body}`);
    }
  }

  parts.push('Selesai dibacakan oleh Audio Library FikLib.');
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function ensurePdfExistsCheck(filePath: string): boolean {
  try {
    if (!fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    if (stat.size < 400) return false;
    const fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(5);
    fs.readSync(fd, head, 0, 5, 0);
    fs.closeSync(fd);
    return head.toString('ascii') === '%PDF-';
  } catch {
    return false;
  }
}
