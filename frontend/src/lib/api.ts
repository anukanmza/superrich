const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

// Retry wrapper to handle Render free-tier cold starts (server sleeps after 15 min idle)
async function fetchWithRetry(url: string, options?: RequestInit, maxRetries = 3, timeoutMs = 30000): Promise<Response> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs); // default 30s timeout
      
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return res;
    } catch (err: any) {
      if (attempt === maxRetries) throw err;
      // Wait before retrying: 2s, 4s, 8s
      await new Promise(r => setTimeout(r, 2000 * attempt));
    }
  }
  throw new Error('fetchWithRetry: all retries failed');
}

export interface Customer {
  id: number;
  name: string;
  phone?: string;
  disc?: number;
  color?: string;
  tc?: string;
}

export interface EntryInput {
  number: string;
  type: string;
  amount: number;
}

export interface Bill {
  id: number;
  customerId: number;
  customer: Customer;
  total: number;
  status: string;
  createdAt: string;
  entries: {
    id: number;
    number: string;
    type: string;
    amount: number;
  }[];
}

export async function fetchCustomers(): Promise<Customer[]> {
  const res = await fetchWithRetry(`${API_BASE}/customers`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch customers');
  return res.json();
}

export async function createCustomer(data: Partial<Customer>) {
  const res = await fetchWithRetry(`${API_BASE}/customers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to create customer');
  return res.json();
}

export async function updateCustomer(id: number, data: Partial<Customer>) {
  const res = await fetchWithRetry(`${API_BASE}/customers/${id}`, {
    method: 'PUT', // or PATCH depending on your NestJS controller
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to update customer');
  return res.json();
}

export interface BillInput {
  customerId: number;
  entries: EntryInput[];
}

export interface TopbarSummary {
  period: string;
  master_pin: string;
  totalRecv: number;
  totalSent: number;
  totalKeep: number;
}

export const DATA_CHANGED_EVENT = 'lotto:data-changed';

function notifyDataChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
  }
}

export async function fetchTopbarSummary(): Promise<TopbarSummary> {
  const res = await fetchWithRetry(`${API_BASE}/bills/topbar`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch topbar summary');
  return res.json();
}

export async function fetchBills(): Promise<Bill[]> {
  const res = await fetchWithRetry(`${API_BASE}/bills`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch bills');
  return res.json();
}

export async function createBill(data: BillInput) {
  const res = await fetchWithRetry(`${API_BASE}/bills`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to create bill');
  const json = await res.json();
  notifyDataChanged();
  return json;
}

export async function deleteBill(id: number) {
  const res = await fetchWithRetry(`${API_BASE}/bills/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete bill');
  const json = await res.json();
  notifyDataChanged();
  return json;
}

export async function updateBill(id: number, data: { entries: EntryInput[] }) {
  const res = await fetchWithRetry(`${API_BASE}/bills/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to update bill');
  const json = await res.json();
  notifyDataChanged();
  return json;
}

export async function getSettings() {
  const res = await fetchWithRetry(`${API_BASE}/settings`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch settings');
  return res.json();
}

export async function updateSettings(data: Record<string, any>) {
  const res = await fetchWithRetry(`${API_BASE}/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    let errMsg = 'Failed to update settings';
    try {
      const errBody = await res.json();
      if (errBody.message) errMsg = errBody.message;
    } catch (e) {}
    throw new Error(errMsg);
  }
  const json = await res.json();
  notifyDataChanged();
  return json;
}

export async function getArchives() {
  const res = await fetchWithRetry(`${API_BASE}/bills/archives`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch archives');
  return res.json();
}

export async function getArchiveById(id: number) {
  const res = await fetchWithRetry(`${API_BASE}/bills/archives/${id}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch archive');
  return res.json();
}

export async function archiveCurrentPeriod(periodName: string, cutoutsJson: string, resultsJson: string) {
  const res = await fetchWithRetry(`${API_BASE}/bills/archive`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ periodName, cutoutsJson, resultsJson }),
  });
  if (!res.ok) throw new Error('Failed to archive period');
  const json = await res.json();
  notifyDataChanged();
  return json;
}

export async function deleteCustomer(id: number) {
  const res = await fetchWithRetry(`${API_BASE}/customers/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete customer');
  return res.json();
}

export async function deleteArchive(id: number) {
  const res = await fetchWithRetry(`${API_BASE}/bills/archives/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete archive');
  return res.json();
}

export async function getAnalysis(options?: { apiKey?: string, model?: string }) {
  // Backend already retries Gemini (2s/4s/8s), so use a single attempt with a long timeout (3 min)
  const res = await fetchWithRetry(`${API_BASE}/analysis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options || {})
  }, 1, 180000);
  if (!res.ok) {
    let errMessage = 'Failed to fetch analysis';
    try {
      const errData = await res.json();
      if (errData.message) errMessage = errData.message;
    } catch(e) {}
    throw new Error(errMessage);
  }
  return res.json();
}

export async function getAiHistory() {
  const res = await fetchWithRetry(`${API_BASE}/analysis/history`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch AI history');
  return res.json();
}

export async function getAiStats() {
  const res = await fetchWithRetry(`${API_BASE}/analysis/stats`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch AI stats');
  return res.json();
}

export async function getLatestPrediction() {
  const res = await fetchWithRetry(`${API_BASE}/analysis/latest-prediction`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch latest prediction');
  const text = await res.text();
  if (!text) return null;
  return JSON.parse(text);
}

export async function addAiHistory(data: { period: string, top3: string, bot2: string }) {
  const res = await fetchWithRetry(`${API_BASE}/analysis/history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    let msg = 'Failed to add AI history';
    try { const j = await res.json(); if (j?.message) msg = j.message; } catch (e) {}
    throw new Error(msg);
  }
  return res.json();
}

export async function resetAiStats() {
  const res = await fetchWithRetry(`${API_BASE}/analysis/fix-db`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Failed to reset AI stats');
  return res.json();
}

// ===== Lao lottery AI =====
async function laoJson(res: Response, fallback: string) {
  if (!res.ok) {
    let msg = fallback;
    try { const j = await res.json(); if (j?.message) msg = Array.isArray(j.message) ? j.message.join(', ') : j.message; } catch (e) {}
    throw new Error(msg);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function runLaoAnalysis(options?: { apiKey?: string, model?: string }) {
  // Backend retries Gemini itself, so single attempt with a long timeout (3 min)
  const res = await fetchWithRetry(`${API_BASE}/lao-analysis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options || {}),
  }, 1, 180000);
  return laoJson(res, 'วิเคราะห์หวยลาวไม่สำเร็จ');
}

export async function getLaoLatestPrediction() {
  const res = await fetchWithRetry(`${API_BASE}/lao-analysis/latest-prediction`, { cache: 'no-store' });
  return laoJson(res, 'โหลดผลวิเคราะห์ล่าสุดไม่สำเร็จ');
}

export async function getLaoHistory() {
  const res = await fetchWithRetry(`${API_BASE}/lao-analysis/history`, { cache: 'no-store' });
  return laoJson(res, 'โหลดประวัติหวยลาวไม่สำเร็จ');
}

export async function getLaoStats() {
  const res = await fetchWithRetry(`${API_BASE}/lao-analysis/stats`, { cache: 'no-store' });
  return laoJson(res, 'โหลดสถิติหวยลาวไม่สำเร็จ');
}

export async function addLaoHistory(data: { period: string, result4: string, checkLatest?: boolean }) {
  // single attempt: avoid duplicate inserts on retry
  const res = await fetchWithRetry(`${API_BASE}/lao-analysis/history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }, 1);
  return laoJson(res, 'บันทึกผลรางวัลไม่สำเร็จ');
}

export async function importLaoHistory(text: string) {
  const res = await fetchWithRetry(`${API_BASE}/lao-analysis/history/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  }, 1, 60000);
  return laoJson(res, 'นำเข้าข้อมูลไม่สำเร็จ');
}

export async function deleteLaoHistory(id: number) {
  const res = await fetchWithRetry(`${API_BASE}/lao-analysis/history/${id}`, { method: 'DELETE' }, 1);
  return laoJson(res, 'ลบข้อมูลไม่สำเร็จ');
}
