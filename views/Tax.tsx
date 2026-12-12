
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { ELIGIBLE_TAX_CATEGORIES, getLocalDateStr, compressReceiptImage } from '../types';
import { Card, Button, Input, Select, Badge } from '../components/Shared';
import { ReceiptCropModal } from '../components/ReceiptCropModal';
import { FileText, Plus, Trash2, Download, Link2, Edit2, X, Save, Calendar, Image as ImageIcon, Printer, AlertCircle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';

// Year-by-Year Malaysian LHDN Tax Relief Caps & Categories (YA 2024 - YA 2026+)
const getTaxConfigForYear = (year: number): { caps: Record<string, number>; categories: string[]; note: string } => {
  const baseCaps: Record<string, number> = {
    "Parent Nursing Care": 8000,
    "Parent care": 8000,
    "Medical Checkup": 1000,
    "Vaccination": 1000,
    "Books": 2500,
    "Lifestyle": 2500,
    "Sports Equipment": 1000,
    "PRS": 3000,
    "SSPN": 8000,
    "EPF EE": 4000,
    "Voluntary contributions to EPF": 4000,
    "Insurance": 3000,
    "Education & Medical Insurance": year >= 2025 ? 4000 : 3000,
    "SOCSO": 350,
    "EIS EE": 350,
    "Education Fees (Self)": 7000,
    "Childcare Fees": 3000,
  };

  const extraCategories = [
    "Education & Medical Insurance",
    "Education Fees (Self)",
    "Childcare Fees",
  ];

  if (year >= 2025) {
    baseCaps["First Home Loan Interest"] = 7000;
    baseCaps["EV Charging & Composting"] = 2500;
    extraCategories.push("First Home Loan Interest", "EV Charging & Composting");
  }

  if (year >= 2026) {
    baseCaps["Domestic Tourism & Cultural Entry"] = 1000;
    extraCategories.push("Domestic Tourism & Cultural Entry");
  }

  const allCategories = Array.from(new Set([...ELIGIBLE_TAX_CATEGORIES, ...extraCategories]));

  let note = "YA 2024 LHDN limits";
  if (year === 2025) note = "YA 2025: Edu/Med Insurance ↑ RM4k, First Home Loan (RM7k/5k), EV/Compost (RM2.5k)";
  else if (year >= 2026) note = `YA ${year}: Tourism/Cultural Entry (RM1k), Childcare ≤12y (RM3k), Home CCTV/Grinder in EV (RM2.5k), Edu/Med Ins (RM4k)`;

  return { caps: baseCaps, categories: allCategories, note };
};

export const TaxView: React.FC = () => {
  const { data, addTaxItem, deleteTaxItem, updateTaxItem, updateTaxYearConfig, updateTransaction, exportDataCSV } = useApp();
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [recordFilter, setRecordFilter] = useState<'all' | 'no_receipt' | 'no_einv' | 'no_photo'>('all');
  const [manualReceiptImage, setManualReceiptImage] = useState<string | null>(null);
  const [manualReceiptImage2, setManualReceiptImage2] = useState<string | null>(null);
  const [viewingReceiptItem, setViewingReceiptItem] = useState<any | null>(null);
  const [cropSession, setCropSession] = useState<{ src: string; target: 'manual1' | 'manual2' | 'edit1' | 'edit2' } | null>(null);
  const manualPhotoRef = useRef<HTMLInputElement | null>(null);
  const manualPhotoRef2 = useRef<HTMLInputElement | null>(null);
  const editPhotoRef = useRef<HTMLInputElement | null>(null);
  const editPhotoRef2 = useRef<HTMLInputElement | null>(null);

  const handleDownloadJpg = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
  };

  // Manage Tax Categories & Caps Modal + Yearly Jan 1 Prompt
  const [showManageTaxModal, setShowManageTaxModal] = useState(false);
  const [showYearPrompt, setShowYearPrompt] = useState(false);
  const [newTaxCatName, setNewTaxCatName] = useState('');
  const [newTaxCatCap, setNewTaxCatCap] = useState('');

  const defaultYearConfig = useMemo(() => getTaxConfigForYear(selectedYear), [selectedYear]);
  const yearTaxConfig = useMemo(() => {
    const saved = data.taxConfigs?.[selectedYear];
    if (saved) {
      return {
        categories: saved.categories,
        caps: saved.caps,
        note: saved.reviewed ? `YA ${selectedYear} (Custom / Reviewed)` : defaultYearConfig.note
      };
    }
    return defaultYearConfig;
  }, [data.taxConfigs, selectedYear, defaultYearConfig]);

  // Auto-prompt on Jan 1+ of a new year (2027+) or when switching to an unreviewed future year
  useEffect(() => {
    const saved = data.taxConfigs?.[selectedYear];
    if (selectedYear >= 2027 && !saved?.reviewed) {
      setShowYearPrompt(true);
    } else {
      setShowYearPrompt(false);
    }
  }, [selectedYear, data.taxConfigs]);

  const handleConfirmYearCaps = () => {
    updateTaxYearConfig(selectedYear, {
      categories: yearTaxConfig.categories,
      caps: yearTaxConfig.caps,
      reviewed: true
    });
    setShowYearPrompt(false);
    setShowManageTaxModal(false);
  };

  const handleAddTaxCat = () => {
    const trimmed = newTaxCatName.trim();
    if (!trimmed) return;
    const capNum = parseFloat(newTaxCatCap);
    const updatedCats = yearTaxConfig.categories.includes(trimmed)
      ? yearTaxConfig.categories
      : [...yearTaxConfig.categories, trimmed];
    const updatedCaps = { ...yearTaxConfig.caps };
    if (!isNaN(capNum) && capNum > 0) updatedCaps[trimmed] = capNum;
    updateTaxYearConfig(selectedYear, { categories: updatedCats, caps: updatedCaps, reviewed: true });
    setCategory(trimmed);
    setNewTaxCatName('');
    setNewTaxCatCap('');
  };

  const handleUpdateTaxCap = (cat: string, capStr: string) => {
    const capNum = parseFloat(capStr);
    const updatedCaps = { ...yearTaxConfig.caps };
    if (!isNaN(capNum) && capNum > 0) {
      updatedCaps[cat] = capNum;
    } else {
      delete updatedCaps[cat];
    }
    updateTaxYearConfig(selectedYear, { categories: yearTaxConfig.categories, caps: updatedCaps, reviewed: true });
  };

  const handleDeleteTaxCat = (cat: string) => {
    if (yearTaxConfig.categories.length <= 1) return;
    const updatedCats = yearTaxConfig.categories.filter(c => c !== cat);
    const updatedCaps = { ...yearTaxConfig.caps };
    delete updatedCaps[cat];
    updateTaxYearConfig(selectedYear, { categories: updatedCats, caps: updatedCaps, reviewed: true });
    if (category === cat && updatedCats[0]) setCategory(updatedCats[0]);
  };
  
  // Add Form State
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(ELIGIBLE_TAX_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getLocalDateStr());
  const [receipt, setReceipt] = useState('');
  const [eInvoice, setEInvoice] = useState(false);

  // Edit Modal State
  const [editingItem, setEditingItem] = useState<any | null>(null);

  // Dynamic Year Generation
  const yearOptions = useMemo(() => {
      const currentYear = new Date().getFullYear();
      const years = new Set<number>();
      
      // Default range 2021 -> Current + 2
      const maxYear = Math.max(2050, currentYear + 15);
      for (let y = 2021; y <= maxYear; y++) {
          years.add(y);
      }

      // Scan Manual Items
      data.taxItems.forEach(t => years.add(t.year));

      // Scan Transactions
      data.transactions.forEach(t => {
          if (t.isTaxRelief) {
              const y = parseInt(t.date.split('-')[0]);
              if (!isNaN(y)) years.add(y);
          }
      });

      return Array.from(years).sort((a, b) => b - a);
  }, [data.taxItems, data.transactions]);

  // Combine Manual Tax Items + Synced Expenses
  const allItems = useMemo(() => {
    const manualItems = data.taxItems.filter(t => t.year === selectedYear).map(t => ({...t, isManual: true}));
    
    // Sync from Expenses where isTaxRelief is true
    const syncedItems = data.transactions
      .filter(t => t.isTaxRelief && t.date.startsWith(selectedYear.toString()))
      .map(t => ({
        id: `synced-${t.id}`,
        year: parseInt(t.date.split('-')[0]),
        category: t.category,
        description: t.description,
        amount: t.amount,
        date: t.date,
        receiptNumber: t.receiptNumber || '', // Pull from transaction
        hasEInvoice: t.hasEInvoice || false, // Pull from transaction
        receiptImage: t.receiptImage || undefined, // Pull stored receipt proof
        receiptImage2: t.receiptImage2 || undefined, // Pull optional 2nd photo
        isManual: false,
        originalId: t.id // Reference to real transaction ID
      }));

    return [...manualItems, ...syncedItems].sort((a,b) => b.date.localeCompare(a.date));
  }, [data.taxItems, data.transactions, selectedYear]);

  // Separate Reliefs vs PCB (Tax Paid)
  const reliefItems = allItems.filter(t => t.category !== 'PCB' && t.category !== 'Income Tax');
  const taxPaidItems = allItems.filter(t => t.category === 'PCB' || t.category === 'Income Tax');

  const totalRelief = reliefItems.reduce((sum, t) => sum + t.amount, 0);
  const totalTaxPaid = taxPaidItems.reduce((sum, t) => sum + t.amount, 0);

  // DATA FOR CHARTS
  const taxReliefByCategory = useMemo(() => {
      const breakdown: Record<string, number> = {};
      reliefItems.forEach(t => {
          breakdown[t.category] = (breakdown[t.category] || 0) + t.amount;
      });
      return Object.keys(breakdown).map(cat => ({
          name: cat,
          value: breakdown[cat]
      })).sort((a,b) => b.value - a.value);
  }, [reliefItems]);

  const pcbMonthlyData = useMemo(() => {
      const buckets = Array.from({length: 12}, (_, i) => ({
          name: new Date(selectedYear, i, 1).toLocaleDateString('default', {month:'short'}),
          PCB: 0
      }));
      
      taxPaidItems.forEach(t => {
          const monthIdx = parseInt(t.date.split('-')[1]) - 1;
          if (buckets[monthIdx]) {
              buckets[monthIdx].PCB += t.amount;
          }
      });
      return buckets;
  }, [taxPaidItems, selectedYear]);


  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount) return;
    addTaxItem({
        id: Date.now().toString(),
        year: selectedYear,
        category,
        description,
        amount: parseFloat(amount),
        date: date,
        receiptNumber: receipt,
        hasEInvoice: eInvoice,
        receiptImage: manualReceiptImage || undefined,
        receiptImage2: manualReceiptImage2 || undefined
    });
    setAmount('');
    setDescription('');
    setReceipt('');
    setEInvoice(false);
    setManualReceiptImage(null);
    setManualReceiptImage2(null);
    setDate(getLocalDateStr());
  };

  const handleEditClick = (item: any) => {
      setEditingItem(item);
  };

  const handleUpdateSave = () => {
      if (!editingItem) return;
      
      const newAmount = parseFloat(editingItem.amount);
      const newDesc = editingItem.description;
      const newCat = editingItem.category;
      const newDate = editingItem.date;
      
      if (editingItem.isManual) {
          // Update Manual Tax Item
          updateTaxItem({
              id: editingItem.id,
              year: parseInt(editingItem.date.split('-')[0]),
              category: newCat,
              description: newDesc,
              amount: newAmount,
              date: newDate,
              receiptNumber: editingItem.receiptNumber,
              hasEInvoice: editingItem.hasEInvoice,
              receiptImage: editingItem.receiptImage || undefined,
              receiptImage2: editingItem.receiptImage2 || undefined
          });
      } else {
          // Update Synced Expense Transaction
          // Find original transaction
          const original = data.transactions.find(t => t.id === editingItem.originalId);
          if (original) {
              updateTransaction({
                  ...original,
                  date: newDate,
                  amount: newAmount,
                  description: newDesc,
                  category: newCat,
                  // Save tax specific fields back to transaction
                  receiptNumber: editingItem.receiptNumber,
                  hasEInvoice: editingItem.hasEInvoice,
                  receiptImage: editingItem.receiptImage || undefined,
                  receiptImage2: editingItem.receiptImage2 || undefined
              });
          }
      }
      setEditingItem(null);
  };

  const handleDownload = () => {
      const csv = exportDataCSV('tax');
      const blob = new Blob([csv], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = window.URL.createObjectURL(blob);
      a.download = `tax_relief_${selectedYear}.csv`;
      a.click();
  };

  const handlePrintAuditPack = () => {
      const w = window.open('', '_blank');
      if (!w) {
          alert('Please allow pop-ups to print / save the LHDN Audit Pack as PDF.');
          return;
      }
      const rowsHtml = allItems.map(item => `
        <tr>
          <td>${item.date}</td>
          <td>${item.category}</td>
          <td>${item.description || '-'}</td>
          <td>${item.receiptNumber || '-'}</td>
          <td>${item.hasEInvoice ? 'Yes' : 'No'}</td>
          <td>${item.receiptImage ? 'Attached' : '-'}</td>
          <td style="text-align:right;font-weight:600;">${item.amount.toFixed(2)}</td>
        </tr>
      `).join('');

      const receiptsHtml = allItems.filter(i => i.receiptImage || i.receiptImage2).map((item, idx) => {
        const imgsArr = [item.receiptImage, item.receiptImage2].filter(Boolean) as string[];
        const gridStyle = imgsArr.length > 1
          ? 'display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start;'
          : 'text-align:center;';
        const imgs = `<div style="${gridStyle}">${imgsArr
          .map((src, pIdx) => `<div><p style="font-size:10px;color:#555;margin:0 0 4px;">Photo ${pIdx + 1}</p><img src="${src}" /></div>`)
          .join('')}</div>`;
        return `
        <div class="receipt-page">
          <h3>Receipt #${idx + 1}: ${item.category} (${item.date})</h3>
          <p class="rcpt-meta"><strong>Description:</strong> ${item.description || '-'} | <strong>Amount:</strong> RM ${item.amount.toFixed(2)} | <strong>Receipt #:</strong> ${item.receiptNumber || '-'} | <strong>E-Invoice:</strong> ${item.hasEInvoice ? 'Yes' : 'No'}</p>
          ${imgs}
        </div>
      `;
      }).join('');

      w.document.write(`<!DOCTYPE html><html><head><title>LHDN Tax Relief Audit Pack - YA ${selectedYear}</title><style>
        @page{size:A4 portrait;margin:12mm;}
        *{box-sizing:border-box;}
        html,body{margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;color:#111;}
        h1{margin:0 0 4px;font-size:20px;}
        .meta{color:#555;font-size:11px;margin-bottom:14px;}
        table{width:100%;border-collapse:collapse;margin-bottom:18px;font-size:11px;}
        th,td{border:1px solid #d1d5db;padding:5px 7px;text-align:left;}
        th{background:#f3f4f6;}
        .summary{display:flex;gap:12px;margin-bottom:14px;font-size:12px;}
        .box{border:1px solid #d1d5db;border-radius:8px;padding:8px 12px;flex:1;}
        .receipt-page{page-break-before:always;page-break-inside:avoid;break-inside:avoid;max-height:270mm;overflow:hidden;}
        .receipt-page h3{margin:0 0 4px;font-size:15px;}
        .rcpt-meta{font-size:11px;margin:0 0 8px;color:#333;}
        .receipt-page img{max-width:100%;max-height:215mm;width:auto;height:auto;object-fit:contain;border:1px solid #ccc;border-radius:4px;display:block;margin:0 auto;}
      </style></head><body>
        <h1>LHDN Tax Relief Audit Pack — YA ${selectedYear}</h1>
        <div class="meta">Generated on ${new Date().toLocaleString()} • Keep supporting records for 7 years per LHDN guidelines.</div>
        <div class="summary">
          <div class="box"><strong>Total Relief Claimable:</strong><br/>MYR ${totalRelief.toFixed(2)}</div>
          <div class="box"><strong>Total Tax Paid (PCB):</strong><br/>MYR ${totalTaxPaid.toFixed(2)}</div>
          <div class="box"><strong>Receipts Attached:</strong><br/>${allItems.filter(i => i.receiptImage).length} / ${allItems.length}</div>
        </div>
        <table>
          <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Receipt #</th><th>E-Inv</th><th>Photo</th><th style="text-align:right;">Amount (RM)</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="7" style="text-align:center;">No records</td></tr>'}</tbody>
        </table>
        ${receiptsHtml}
        <script>window.onload=function(){window.print();}</script>
      </body></html>`);
      w.document.close();
  };

  return (
    <div className="space-y-6 pb-24">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Tax Relief</h1>
        <div className="flex gap-2">
            <select 
                value={selectedYear} 
                onChange={e => setSelectedYear(parseInt(e.target.value))}
                className="bg-gray-100 rounded-lg px-3 py-1 text-sm font-semibold focus:outline-none"
            >
                {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            <button onClick={handlePrintAuditPack} className="p-2 bg-indigo-100 rounded-full text-indigo-600" title={`Print / Save PDF Audit Pack (YA ${selectedYear})`}>
                <Printer size={20} />
            </button>
            <button onClick={handleDownload} className="p-2 bg-gray-100 rounded-full text-gray-600" title="Export CSV">
                <Download size={20} />
            </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
          <Card className="bg-indigo-600 text-white">
              <p className="text-indigo-200 text-[10px] uppercase">Total Relief Claimable</p>
              <p className="text-2xl font-bold mt-1">MYR {totalRelief.toLocaleString()}</p>
          </Card>
          <Card className="bg-teal-600 text-white">
              <p className="text-teal-200 text-[10px] uppercase">Total Tax Paid (PCB)</p>
              <p className="text-2xl font-bold mt-1">MYR {totalTaxPaid.toLocaleString()}</p>
          </Card>
      </div>

      <Card title="Monthly Tax Paid (PCB)">
          <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pcbMonthlyData} margin={{ top: 5, right: 0, left: -20, bottom: 0 }}>
                      <XAxis dataKey="name" fontSize={10} tickLine={false} axisLine={false} interval={0} />
                      <YAxis fontSize={10} tickLine={false} axisLine={false}/>
                      <Tooltip cursor={{fill: '#f3f4f6'}} />
                      <Bar dataKey="PCB" fill="#0D9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
              </ResponsiveContainer>
          </div>
      </Card>

      <Card title="Relief by Category">
          <div className="h-[250px] w-full">
              {taxReliefByCategory.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={taxReliefByCategory} margin={{ top: 5, right: 0, left: -20, bottom: 5 }}>
                          <XAxis dataKey="name" fontSize={10} tickLine={false} axisLine={false} interval={0} angle={-45} textAnchor="end" height={80}/>
                          <YAxis fontSize={10} tickLine={false} axisLine={false}/>
                          <Tooltip cursor={{fill: '#f3f4f6'}} />
                          <Bar dataKey="value" fill="#6366F1" radius={[4, 4, 0, 0]} name="Amount" />
                      </BarChart>
                  </ResponsiveContainer>
              ) : <div className="h-full flex items-center justify-center text-gray-400">No Relief Data</div>}
          </div>
          <div className="mt-4 pt-3 border-t border-gray-100 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">LHDN YA {selectedYear} Relief Caps</p>
              <button
                type="button"
                onClick={() => setShowManageTaxModal(true)}
                className="text-[11px] font-semibold text-ios-blue hover:underline"
              >
                + Add / Edit Caps
              </button>
            </div>
            <p className="text-[10px] text-indigo-700 bg-indigo-50 border border-indigo-100 rounded px-2 py-1">{yearTaxConfig.note}</p>
            {taxReliefByCategory.some(c => yearTaxConfig.caps[c.name]) ? (
              taxReliefByCategory
                .filter(c => yearTaxConfig.caps[c.name])
                .map(c => {
                  const cap = yearTaxConfig.caps[c.name];
                  const pct = Math.min(100, Math.round((c.value / cap) * 100));
                  return (
                    <div key={c.name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-gray-700">{c.name}</span>
                        <span className="text-gray-500">
                          <span className="font-semibold text-gray-800">{c.value.toLocaleString()}</span> / {cap.toLocaleString()}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pct >= 100 ? 'bg-green-500' : 'bg-indigo-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
            ) : (
              <p className="text-xs text-gray-400 italic">Add relief records to track YA {selectedYear} caps.</p>
            )}
          </div>
      </Card>

      <Card title="Add Manual Record">
          <form onSubmit={handleSubmit} className="space-y-3">
              <Select label="Category" value={category} onChange={e => setCategory(e.target.value)}>
                  {yearTaxConfig.categories.map(c => (
                    <option key={c} value={c}>
                      {c}{yearTaxConfig.caps[c] ? ` (Cap RM ${yearTaxConfig.caps[c].toLocaleString()})` : ''}
                    </option>
                  ))}
              </Select>
              <Input label="Description" value={description} onChange={e => setDescription(e.target.value)} placeholder="Item details" required/>
              <div className="grid grid-cols-2 gap-3">
                <Input type="number" label="Amount" value={amount} onChange={e => setAmount(e.target.value)} required/>
                <Input type="date" label="Date" value={date} onChange={e => setDate(e.target.value)} required/>
              </div>
              <Input label="Receipt #" value={receipt} onChange={e => setReceipt(e.target.value)}/>
              
              <div className="flex items-center gap-2 py-2">
                  <input type="checkbox" checked={eInvoice} onChange={e => setEInvoice(e.target.checked)} id="einv" className="w-5 h-5 rounded text-ios-blue"/>
                  <label htmlFor="einv" className="text-sm text-gray-700">E-Invoice Obtained</label>
              </div>
              <div className="space-y-2">
                <input
                  ref={manualPhotoRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const previewUrl = await compressReceiptImage(f, 1800, 0.9);
                    setCropSession({ src: previewUrl, target: 'manual1' });
                  }}
                  className="hidden"
                />
                <input
                  ref={manualPhotoRef2}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const previewUrl = await compressReceiptImage(f, 1800, 0.9);
                    setCropSession({ src: previewUrl, target: 'manual2' });
                  }}
                  className="hidden"
                />
                {manualReceiptImage ? (
                  <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                    <img src={manualReceiptImage} alt="Receipt 1" className="w-10 h-10 object-cover rounded border border-gray-200" />
                    <span className="text-xs font-semibold text-emerald-700 flex-1">Photo 1 attached</span>
                    <button type="button" onClick={() => setCropSession({ src: manualReceiptImage, target: 'manual1' })} className="text-xs text-ios-blue px-1">Crop</button>
                    <button type="button" onClick={() => setManualReceiptImage(null)} className="text-xs text-red-500 px-1">Remove</button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => manualPhotoRef.current?.click()}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-dashed border-gray-300 text-xs font-medium text-gray-600 hover:border-ios-blue hover:text-ios-blue"
                  >
                    <ImageIcon size={14} /> Attach Receipt Photo 1 (Crop & Enhance)
                  </button>
                )}
                {manualReceiptImage2 ? (
                  <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                    <img src={manualReceiptImage2} alt="Receipt 2" className="w-10 h-10 object-cover rounded border border-gray-200" />
                    <span className="text-xs font-semibold text-emerald-700 flex-1">Photo 2 attached</span>
                    <button type="button" onClick={() => setCropSession({ src: manualReceiptImage2, target: 'manual2' })} className="text-xs text-ios-blue px-1">Crop</button>
                    <button type="button" onClick={() => setManualReceiptImage2(null)} className="text-xs text-red-500 px-1">Remove</button>
                  </div>
                ) : manualReceiptImage && (
                  <button
                    type="button"
                    onClick={() => manualPhotoRef2.current?.click()}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-dashed border-gray-300 text-[11px] font-medium text-gray-500 hover:border-ios-blue hover:text-ios-blue"
                  >
                    <Plus size={12} /> Add 2nd Photo (Page 2 / Official Receipt)
                  </button>
                )}
              </div>
              <Button type="submit" className="w-full flex justify-center gap-2"><Plus size={18}/> Add Record</Button>
          </form>
      </Card>

      <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-gray-700 ml-1">Records for {selectedYear}</h3>
            <div className="flex gap-1 flex-wrap justify-end">
              {[
                { id: 'all', label: 'All' },
                { id: 'no_receipt', label: 'No Ref' },
                { id: 'no_einv', label: 'No E-Inv' },
                { id: 'no_photo', label: 'No Photo' }
              ].map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRecordFilter(f.id as any)}
                  className={`text-[10px] px-2 py-1 rounded-md font-semibold ${recordFilter === f.id ? 'bg-ios-blue text-white' : 'bg-gray-100 text-gray-600'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          {allItems.filter(t => {
            if (recordFilter === 'no_receipt') return !t.receiptNumber;
            if (recordFilter === 'no_einv') return !t.hasEInvoice;
            if (recordFilter === 'no_photo') return !t.receiptImage;
            return true;
          }).length === 0 ? <p className="text-gray-400 text-center py-4">No records found.</p> : 
            allItems.filter(t => {
              if (recordFilter === 'no_receipt') return !t.receiptNumber;
              if (recordFilter === 'no_einv') return !t.hasEInvoice;
              if (recordFilter === 'no_photo') return !t.receiptImage;
              return true;
            }).map(t => {
              const missingProof = !t.receiptNumber && !t.hasEInvoice && !t.receiptImage && t.category !== 'PCB';
              return (
                <div key={t.id} className={`bg-white p-4 rounded-xl shadow-sm border ${t.isManual ? 'border-gray-100' : 'border-blue-100 bg-blue-50/20'} flex justify-between items-center gap-2`}>
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                           <p className="font-semibold text-gray-900">{t.category}</p>
                           {!t.isManual && <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded flex items-center gap-1"><Link2 size={10}/> Synced</span>}
                           {missingProof && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded flex items-center gap-0.5 font-medium"><AlertCircle size={10}/> No Proof</span>}
                        </div>
                        <p className="text-sm text-gray-500 truncate">{t.description}</p>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <span className="text-xs text-gray-400">{t.date}</span>
                            {t.receiptNumber && <span className="text-xs bg-gray-100 px-2 py-0.5 rounded text-gray-600">Ref: {t.receiptNumber}</span>}
                            {t.hasEInvoice && <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded flex items-center gap-1"><FileText size={10}/> E-Inv</span>}
                            {t.receiptImage && (
                              <button
                                type="button"
                                onClick={() => setViewingReceiptItem(t)}
                                className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded flex items-center gap-1 font-medium hover:bg-emerald-200"
                              >
                                <ImageIcon size={10}/> View Receipt
                              </button>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                        <div className="text-right">
                           <span className="font-bold text-gray-800 block">{t.amount.toFixed(2)}</span>
                           <button 
                                onClick={() => handleEditClick(t)}
                                className="text-[10px] text-blue-600 hover:underline mt-1 inline-flex items-center gap-1"
                           >
                               <Edit2 size={8}/> Edit
                           </button>
                        </div>
                        {t.isManual ? (
                            <button onClick={() => { if (window.confirm(`Delete tax record "${t.description || t.category}" (${t.amount.toFixed(2)})?`)) deleteTaxItem(t.id); }} className="text-gray-300 hover:text-red-500"><Trash2 size={16}/></button>
                        ) : (
                           <div className="w-4"></div> 
                        )}
                    </div>
                </div>
              );
            })
          }
      </div>

      {/* EDIT MODAL */}
      {editingItem && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden">
                  <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                      <span className="font-bold">Edit Record</span>
                      <button onClick={() => setEditingItem(null)}><X size={20}/></button>
                  </div>
                  <div className="p-4 space-y-3">
                      {!editingItem.isManual && (
                          <div className="bg-blue-50 p-2 rounded text-xs text-blue-800 mb-2">
                              Note: This is a synced item. Editing this will update the original source record.
                          </div>
                      )}
                      <Select label="Category" value={editingItem.category} onChange={e => setEditingItem({...editingItem, category: e.target.value})}>
                          {yearTaxConfig.categories.map(c => (
                            <option key={c} value={c}>
                              {c}{yearTaxConfig.caps[c] ? ` (Cap RM ${yearTaxConfig.caps[c].toLocaleString()})` : ''}
                            </option>
                          ))}
                      </Select>
                      <Input label="Description" value={editingItem.description} onChange={e => setEditingItem({...editingItem, description: e.target.value})} />
                      <div className="grid grid-cols-2 gap-3">
                          <Input type="number" label="Amount" value={editingItem.amount} onChange={e => setEditingItem({...editingItem, amount: e.target.value})} />
                          <Input type="date" label="Date" value={editingItem.date} onChange={e => setEditingItem({...editingItem, date: e.target.value})} />
                      </div>
                      
                      {/* Make these available even for synced items now */}
                      <Input label="Receipt #" value={editingItem.receiptNumber || ''} onChange={e => setEditingItem({...editingItem, receiptNumber: e.target.value})}/>
                      <div className="flex items-center gap-2 py-2">
                            <input type="checkbox" checked={editingItem.hasEInvoice} onChange={e => setEditingItem({...editingItem, hasEInvoice: e.target.checked})} id="edit-einv" className="w-5 h-5 rounded text-ios-blue"/>
                            <label htmlFor="edit-einv" className="text-sm text-gray-700">E-Invoice Obtained</label>
                      </div>
                      <div className="space-y-2">
                        <input
                          ref={editPhotoRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            const previewUrl = await compressReceiptImage(f, 1800, 0.9);
                            setCropSession({ src: previewUrl, target: 'edit1' });
                          }}
                          className="hidden"
                        />
                        <input
                          ref={editPhotoRef2}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            const previewUrl = await compressReceiptImage(f, 1800, 0.9);
                            setCropSession({ src: previewUrl, target: 'edit2' });
                          }}
                          className="hidden"
                        />
                        {editingItem.receiptImage ? (
                          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                            <img src={editingItem.receiptImage} alt="Receipt 1" className="w-10 h-10 object-cover rounded border border-gray-200" />
                            <span className="text-xs font-semibold text-emerald-700 flex-1">Photo 1</span>
                            <button type="button" onClick={() => setCropSession({ src: editingItem.receiptImage, target: 'edit1' })} className="text-xs text-ios-blue px-1">Crop</button>
                            <button type="button" onClick={() => editPhotoRef.current?.click()} className="text-xs text-blue-600 px-1">Replace</button>
                            <button type="button" onClick={() => setEditingItem({...editingItem, receiptImage: undefined})} className="text-xs text-red-500 px-1">Del</button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => editPhotoRef.current?.click()}
                            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-dashed border-gray-300 text-xs font-medium text-gray-600 hover:border-ios-blue hover:text-ios-blue"
                          >
                            <ImageIcon size={14} /> Attach Photo 1 (Crop & Enhance)
                          </button>
                        )}
                        {editingItem.receiptImage2 ? (
                          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                            <img src={editingItem.receiptImage2} alt="Receipt 2" className="w-10 h-10 object-cover rounded border border-gray-200" />
                            <span className="text-xs font-semibold text-emerald-700 flex-1">Photo 2</span>
                            <button type="button" onClick={() => setCropSession({ src: editingItem.receiptImage2, target: 'edit2' })} className="text-xs text-ios-blue px-1">Crop</button>
                            <button type="button" onClick={() => editPhotoRef2.current?.click()} className="text-xs text-blue-600 px-1">Replace</button>
                            <button type="button" onClick={() => setEditingItem({...editingItem, receiptImage2: undefined})} className="text-xs text-red-500 px-1">Del</button>
                          </div>
                        ) : editingItem.receiptImage && (
                          <button
                            type="button"
                            onClick={() => editPhotoRef2.current?.click()}
                            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-dashed border-gray-300 text-[11px] font-medium text-gray-500 hover:border-ios-blue hover:text-ios-blue"
                          >
                            <Plus size={12} /> Add 2nd Photo (Page 2 / Official Receipt)
                          </button>
                        )}
                      </div>
                  </div>
                  <div className="p-4 bg-gray-50">
                      <Button onClick={handleUpdateSave} className="w-full flex justify-center items-center gap-2">
                          <Save size={18}/> Save Changes
                      </Button>
                  </div>
              </div>
          </div>
      )}
      {/* --- NEW YEAR TAX RELIEF REVIEW PROMPT (Jan 1+) --- */}
      {showYearPrompt && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-ios-blue font-bold text-base">
              <Calendar size={20} />
              <span>YA {selectedYear} Tax Relief Check</span>
            </div>
            <p className="text-sm text-gray-600 leading-relaxed">
              Starting a new year (<strong>YA {selectedYear}</strong>)! Would you like to review or update your LHDN tax relief categories and caps for this year?
            </p>
            <div className="flex flex-col gap-2">
              <Button
                onClick={() => {
                  setShowYearPrompt(false);
                  setShowManageTaxModal(true);
                }}
                className="w-full"
              >
                Review & Edit Caps
              </Button>
              <Button onClick={handleConfirmYearCaps} variant="secondary" className="w-full">
                Keep Current Caps
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* --- MANAGE TAX CATEGORIES & CAPS MODAL --- */}
      {showManageTaxModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md p-4 space-y-3 max-h-[85vh] flex flex-col shadow-2xl">
            <div className="flex justify-between items-center border-b border-gray-100 pb-2">
              <span className="font-bold text-gray-800 text-sm">YA {selectedYear} Tax Categories & Caps</span>
              <button type="button" onClick={handleConfirmYearCaps} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newTaxCatName}
                onChange={e => setNewTaxCatName(e.target.value)}
                placeholder="New relief category..."
                className="flex-1 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-ios-blue"
              />
              <input
                type="number"
                value={newTaxCatCap}
                onChange={e => setNewTaxCatCap(e.target.value)}
                placeholder="Cap (RM)"
                className="w-24 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-ios-blue"
              />
              <button
                type="button"
                onClick={handleAddTaxCat}
                className="px-3 py-1.5 bg-ios-blue text-white text-xs font-semibold rounded-lg"
              >
                Add
              </button>
            </div>
            <div className="overflow-y-auto space-y-1.5 pr-1 flex-1">
              {yearTaxConfig.categories.map(cat => (
                <div key={cat} className="flex items-center justify-between gap-2 bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5">
                  <span className="text-xs font-medium text-gray-800 flex-1 truncate">{cat}</span>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className="text-[10px] text-gray-400">RM</span>
                    <input
                      type="number"
                      value={yearTaxConfig.caps[cat] ?? ''}
                      onChange={e => handleUpdateTaxCap(cat, e.target.value)}
                      placeholder="No cap"
                      className="w-20 px-2 py-1 bg-white border border-gray-200 rounded text-xs text-right focus:outline-none focus:border-ios-blue"
                    />
                    {yearTaxConfig.categories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remove "${cat}" for YA ${selectedYear}?`)) handleDeleteTaxCat(cat);
                        }}
                        className="p-1 text-red-400 hover:text-red-600"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <Button type="button" onClick={handleConfirmYearCaps} className="w-full">
              Done & Save YA {selectedYear}
            </Button>
          </div>
        </div>
      )}
      {/* --- RECEIPT VIEWER & PRINT MODAL --- */}
      {viewingReceiptItem && (viewingReceiptItem.receiptImage || viewingReceiptItem.receiptImage2) && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-3 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <span className="font-bold text-sm text-gray-800 truncate pr-2">LHDN Tax Receipt Proof</span>
              <div className="flex items-center gap-1.5">
                {viewingReceiptItem.receiptImage && (
                  <button
                    type="button"
                    onClick={() => handleDownloadJpg(viewingReceiptItem.receiptImage, `tax_${viewingReceiptItem.year}_${viewingReceiptItem.date}_p1.jpg`)}
                    className="flex items-center gap-1 px-2 py-1 bg-emerald-600 text-white text-xs font-semibold rounded-lg"
                  >
                    <Download size={12} /> JPG
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const w = window.open('', '_blank');
                    if (!w) return;
                    const imgs = [viewingReceiptItem.receiptImage, viewingReceiptItem.receiptImage2].filter(Boolean) as string[];
                    const gridStyle = imgs.length > 1
                      ? 'display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start;'
                      : 'text-align:center;';
                    const imgsHtml = `<div style="${gridStyle}">${imgs
                      .map((src: string, i: number) => `<div><p style="font-size:11px;color:#555;margin:0 0 4px;">Photo ${i + 1}</p><img src="${src}" /></div>`)
                      .join('')}</div>`;
                    w.document.write(`<!DOCTYPE html><html><head><title>Tax Receipt - ${viewingReceiptItem.date}</title><style>
                      @page{size:A4 portrait;margin:12mm;}
                      *{box-sizing:border-box;}
                      html,body{margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;color:#111;}
                      .sheet{width:100%;max-height:270mm;overflow:hidden;page-break-inside:avoid;break-inside:avoid;}
                      h2{margin:0 0 8px;font-size:16px;}
                      table{width:100%;border-collapse:collapse;margin-bottom:10px;}
                      td{padding:4px 8px;border:1px solid #d1d5db;font-size:11px;}
                      img{max-width:100%;max-height:195mm;width:auto;height:auto;object-fit:contain;border:1px solid #ccc;border-radius:4px;display:block;margin:0 auto;}
                    </style></head><body><div class="sheet"><h2>LHDN Tax Relief Receipt Proof (YA ${viewingReceiptItem.year})</h2><table><tr><td><strong>Date</strong></td><td>${viewingReceiptItem.date}</td><td><strong>Amount</strong></td><td><strong>RM ${viewingReceiptItem.amount.toFixed(2)}</strong></td></tr><tr><td><strong>Category</strong></td><td>${viewingReceiptItem.category}</td><td><strong>Receipt #</strong></td><td>${viewingReceiptItem.receiptNumber || '-'}</td></tr><tr><td><strong>Description</strong></td><td>${viewingReceiptItem.description}</td><td><strong>E-Invoice</strong></td><td>${viewingReceiptItem.hasEInvoice ? 'Yes' : 'No'}</td></tr></table>${imgsHtml}</div><script>window.onload=function(){window.print();}</script></body></html>`);
                    w.document.close();
                  }}
                  className="flex items-center gap-1 px-2 py-1 bg-ios-blue text-white text-xs font-semibold rounded-lg"
                >
                  <Printer size={12} /> Print
                </button>
                <button type="button" onClick={() => setViewingReceiptItem(null)} className="p-1 text-gray-400 hover:text-gray-600">
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              <div className="text-xs bg-gray-50 p-2.5 rounded-lg border border-gray-100 space-y-1">
                <div className="flex justify-between"><span className="text-gray-500">YA Year:</span><span className="font-semibold">{viewingReceiptItem.year}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Date:</span><span className="font-semibold">{viewingReceiptItem.date}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Category:</span><span className="font-semibold">{viewingReceiptItem.category}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Description:</span><span className="font-semibold">{viewingReceiptItem.description}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Amount:</span><span className="font-bold text-gray-900">RM {viewingReceiptItem.amount.toFixed(2)}</span></div>
                {viewingReceiptItem.receiptNumber && <div className="flex justify-between"><span className="text-gray-500">Receipt #:</span><span className="font-semibold">{viewingReceiptItem.receiptNumber}</span></div>}
              </div>
              {viewingReceiptItem.receiptImage && (
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-gray-500">Photo 1</span>
                  <img src={viewingReceiptItem.receiptImage} alt="Tax receipt 1" className="w-full rounded-lg border border-gray-200" />
                </div>
              )}
              {viewingReceiptItem.receiptImage2 && (
                <div className="space-y-1 pt-2 border-t border-gray-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-gray-500">Photo 2</span>
                    <button
                      type="button"
                      onClick={() => handleDownloadJpg(viewingReceiptItem.receiptImage2, `tax_${viewingReceiptItem.year}_${viewingReceiptItem.date}_p2.jpg`)}
                      className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1"
                    >
                      <Download size={11} /> Download JPG 2
                    </button>
                  </div>
                  <img src={viewingReceiptItem.receiptImage2} alt="Tax receipt 2" className="w-full rounded-lg border border-gray-200" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- CROP & ENHANCE MODAL --- */}
      {cropSession && (
        <ReceiptCropModal
          imageSrc={cropSession.src}
          title={cropSession.target.endsWith('2') ? 'Crop Photo 2' : 'Crop Receipt Photo 1'}
          onCancel={() => setCropSession(null)}
          onConfirm={(cropped) => {
            const target = cropSession.target;
            setCropSession(null);
            if (target === 'manual1') setManualReceiptImage(cropped);
            else if (target === 'manual2') setManualReceiptImage2(cropped);
            else if (target === 'edit1' && editingItem) setEditingItem({ ...editingItem, receiptImage: cropped });
            else if (target === 'edit2' && editingItem) setEditingItem({ ...editingItem, receiptImage2: cropped });
          }}
        />
      )}
    </div>
  );
};
