
import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { ELIGIBLE_TAX_CATEGORIES, getLocalDateStr } from '../types';
import { Card, Button, Input, Select, Badge } from '../components/Shared';
import { FileText, Plus, Trash2, Download, Link2, Edit2, X, Save, Calendar } from 'lucide-react';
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
  const [recordFilter, setRecordFilter] = useState<'all' | 'no_receipt' | 'no_einv'>('all');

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
        hasEInvoice: eInvoice
    });
    setAmount('');
    setDescription('');
    setReceipt('');
    setEInvoice(false);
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
              hasEInvoice: editingItem.hasEInvoice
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
                  hasEInvoice: editingItem.hasEInvoice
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
  }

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
            <button onClick={handleDownload} className="p-2 bg-gray-100 rounded-full text-gray-600">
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
              <Button type="submit" className="w-full flex justify-center gap-2"><Plus size={18}/> Add Record</Button>
          </form>
      </Card>

      <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-gray-700 ml-1">Records for {selectedYear}</h3>
            <div className="flex gap-1">
              {[
                { id: 'all', label: 'All' },
                { id: 'no_receipt', label: 'No Receipt' },
                { id: 'no_einv', label: 'No E-Inv' }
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
            return true;
          }).length === 0 ? <p className="text-gray-400 text-center py-4">No records found.</p> : 
            allItems.filter(t => {
              if (recordFilter === 'no_receipt') return !t.receiptNumber;
              if (recordFilter === 'no_einv') return !t.hasEInvoice;
              return true;
            }).map(t => (
                <div key={t.id} className={`bg-white p-4 rounded-xl shadow-sm border ${t.isManual ? 'border-gray-100' : 'border-blue-100 bg-blue-50/20'} flex justify-between items-center`}>
                    <div>
                        <div className="flex items-center gap-2">
                           <p className="font-semibold text-gray-900">{t.category}</p>
                           {!t.isManual && <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded flex items-center gap-1"><Link2 size={10}/> Synced</span>}
                        </div>
                        <p className="text-sm text-gray-500">{t.description}</p>
                        <div className="flex items-center gap-2 mt-1">
                            <span className="text-xs text-gray-400">{t.date}</span>
                            {t.receiptNumber && <span className="text-xs bg-gray-100 px-2 py-0.5 rounded text-gray-600">Ref: {t.receiptNumber}</span>}
                            {t.hasEInvoice && <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded flex items-center gap-1"><FileText size={10}/> E-Inv</span>}
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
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
            ))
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
    </div>
  );
};
