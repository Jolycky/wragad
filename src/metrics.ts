// Hitungan untuk Prometheus. Disimpan di memori, jadi kembali ke nol tiap aplikasi dinyalakan ulang.
// Prometheus memang dirancang untuk itu: ia mengenali penghitung yang mulai dari nol lagi.
// Isinya hanya jumlah. Tidak ada alamat email, subjek, atau isi email di sini.
export type Metrics = {
  countRequest(status: number): void
  countEmail(result: 'baru' | 'ganda'): void
  render(): string
}

export function createMetrics(now: () => number = Date.now): Metrics {
  const startedAt = now()
  const requests = new Map<number, number>()
  const emails = { baru: 0, ganda: 0 }

  return {
    countRequest(status) {
      requests.set(status, (requests.get(status) ?? 0) + 1)
    },
    countEmail(result) {
      emails[result]++
    },
    // Format teks Prometheus: satu baris per angka, dengan label di dalam kurung kurawal.
    render() {
      const lines = [
        '# HELP wragad_http_requests_total Permintaan HTTP yang dijawab, per kode status.',
        '# TYPE wragad_http_requests_total counter',
        ...[...requests].sort(([a], [b]) => a - b).map(
          ([status, n]) => `wragad_http_requests_total{status="${status}"} ${n}`,
        ),
        '# HELP wragad_emails_total Email yang diterima pintu webhook, per hasil.',
        '# TYPE wragad_emails_total counter',
        `wragad_emails_total{result="baru"} ${emails.baru}`,
        `wragad_emails_total{result="ganda"} ${emails.ganda}`,
        '# HELP wragad_start_time_seconds Saat aplikasi mulai jalan, dalam detik Unix.',
        '# TYPE wragad_start_time_seconds gauge',
        `wragad_start_time_seconds ${Math.floor(startedAt / 1000)}`,
      ]
      return `${lines.join('\n')}\n`
    },
  }
}
