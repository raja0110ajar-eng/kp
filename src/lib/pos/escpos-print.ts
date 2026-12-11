// src/lib/pos/escpos-print.ts
import type { ReceiptData } from '@/components/pos/ThermalReceipt';
import { formatRupiah } from '@/lib/format';
import { formatOrderCode } from '@/lib/orders/order-code';

interface SerialWritableStream {
  getWriter: () => {
    write: (data: Uint8Array) => Promise<void>;
    releaseLock: () => void;
  };
}

interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: SerialWritableStream | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
}

let connectedPort: SerialPortLike | null = null;
let connectedBaudRate = 9600;

function buildEscPosPlainText(receipt: ReceiptData, cols = 32): string {
  const line = '-'.repeat(cols);
  const center = (text: string) => {
    const clean = text.slice(0, cols);
    const pad = Math.max(0, Math.floor((cols - clean.length) / 2));
    return `${' '.repeat(pad)}${clean}`;
  };
  const lr = (left: string, right: string) => {
    const space = Math.max(1, cols - left.length - right.length);
    return `${left.slice(0, Math.max(1, cols - right.length - 1))}${' '.repeat(space)}${right}`;
  };

  const parts: string[] = [
    '\x1B\x40', // ESC @ (Initialize printer)
    '\x1B\x61\x01', // Center align
    'KARSA PANDIGA\n',
    'Struk Pembayaran Kasir\n',
    '\x1B\x61\x00', // Left align
    `${line}\n`,
    `${lr('Kode', formatOrderCode(receipt.orderCode))}\n`,
    `${lr('Pelanggan', receipt.customerName)}\n`,
    `${line}\n`,
  ];

  for (const item of receipt.items) {
    parts.push(`${item.productName}\n`);
    parts.push(
      `${lr(`${item.quantity}x${formatRupiah(item.unitPrice)}`, formatRupiah(item.lineTotal))}\n`,
    );
  }

  parts.push(`${line}\n`);
  parts.push(`${lr('TOTAL', formatRupiah(receipt.total))}\n`);

  if (receipt.cashReceived !== null) {
    parts.push(`${lr('Tunai', formatRupiah(receipt.cashReceived))}\n`);
  }
  if (receipt.changeAmount !== null) {
    parts.push(`${lr('Kembali', formatRupiah(receipt.changeAmount))}\n`);
  }

  parts.push(`${line}\n`);
  parts.push(`${center('Terima kasih!')}\n\n\n`);
  parts.push('\x1D\x56\x41\x00'); // Partial cut (jika didukung printer)

  return parts.join('');
}

export function isThermalPrinterConnected(): boolean {
  return connectedPort !== null;
}

export async function connectThermalPrinter(
  baudRate = 9600,
): Promise<{ ok: boolean; error?: string }> {
  const nav = navigator as NavigatorWithSerial;
  if (!nav.serial) {
    return {
      ok: false,
      error: 'Browser ini tidak mendukung Web Serial. Gunakan Chrome atau Edge di laptop/PC.',
    };
  }

  try {
    if (connectedPort) {
      try {
        await connectedPort.close();
      } catch {
        // Abaikan jika port sudah tertutup
      }
      connectedPort = null;
    }

    const port = await nav.serial.requestPort();
    await port.open({ baudRate });
    if (!port.writable) {
      await port.close();
      return { ok: false, error: 'Port printer tidak dapat ditulisi.' };
    }

    connectedPort = port;
    connectedBaudRate = baudRate;
    return { ok: true };
  } catch (err) {
    connectedPort = null;
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungkan printer thermal.',
    };
  }
}

export async function disconnectThermalPrinter(): Promise<void> {
  if (!connectedPort) return;
  try {
    await connectedPort.close();
  } catch {
    // Abaikan error saat menutup port
  } finally {
    connectedPort = null;
  }
}

export async function printReceiptToConnectedPrinter(
  receipt: ReceiptData,
  paperWidth: '58mm' | '80mm' = '58mm',
): Promise<{ ok: boolean; error?: string }> {
  if (!connectedPort || !connectedPort.writable) {
    return {
      ok: false,
      error: 'Printer belum terhubung. Klik "Hubungkan Printer" terlebih dahulu.',
    };
  }

  try {
    const writer = connectedPort.writable.getWriter();
    const cols = paperWidth === '58mm' ? 32 : 48;
    const encoded = new TextEncoder().encode(buildEscPosPlainText(receipt, cols));
    await writer.write(encoded);
    writer.releaseLock();
    return { ok: true };
  } catch (err) {
    // Jika kabel terputus, reset status koneksi agar bisa disambungkan ulang
    try {
      await connectedPort.close();
    } catch {
      // Abaikan
    }
    connectedPort = null;
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Koneksi printer terputus (${err.message}). Hubungkan ulang printer.`
          : `Koneksi printer terputus pada baud ${connectedBaudRate}.`,
    };
  }
}