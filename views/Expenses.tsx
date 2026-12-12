
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, EXCLUDED_FROM_BALANCE_CATEGORIES, Transaction, getLocalDateStr, getLocalMonthStr, compressReceiptImage } from '../types';
import { Card, Button, Input, Select, Badge } from '../components/Shared';
import { ReceiptCropModal } from '../components/ReceiptCropModal';
import { Plus, Trash2, AlertTriangle, Download, ChevronLeft, ChevronRight, FileText, ChevronDown, ChevronUp, Info, Edit2, Save, X, Calculator, Camera, Search, Loader2, Image as ImageIcon, Printer } from 'lucide-react';

// Safe arithmetic evaluator for the inline calculator (supports +, -, *, /)
const evaluateExpression = (expr: string): number | null => {
  const sanitized = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/[^0-9+\-*/.() ]/g, '').trim();
  if (!sanitized) return null;
  try {
    // Tokenize numbers and operators safely without eval
    const tokens = sanitized.match(/(\d+\.?\d*|\.\d+|[+\-*/()])/g);
    if (!tokens) return null;
    let pos = 0;
    const parseExpr = (): number => {
      let left = parseTerm();
      while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
        const op = tokens[pos++];
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };
    const parseTerm = (): number => {
      let left = parseFactor();
      while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
        const op = tokens[pos++];
        const right = parseFactor();
        left = op === '*' ? left * right : (right !== 0 ? left / right : NaN);
      }
      return left;
    };
    const parseFactor = (): number => {
      if (tokens[pos] === '-') { pos++; return -parseFactor(); }
      if (tokens[pos] === '+') { pos++; return parseFactor(); }
      if (tokens[pos] === '(') {
        pos++;
        const val = parseExpr();
        if (tokens[pos] === ')') pos++;
        return val;
      }
      const num = parseFloat(tokens[pos++]);
      return num;
    };
    const result = parseExpr();
    if (isNaN(result) || !isFinite(result)) return null;
    return Math.round(result * 100) / 100;
  } catch {
    return null;
  }
};

// Keyword rules to auto-categorize receipt text into EXPENSE_CATEGORIES
const RECEIPT_CATEGORY_RULES: { category: string; keywords: RegExp }[] = [
  { category: "Fuel", keywords: /\b(petronas|shell|caltex|petron|bhp|bhpetrol|ron\s?95|ron\s?97|diesel|petrol|fuel)\b/i },
  { category: "Medical Checkup", keywords: /\b(klinik|clinic|hospital|dental|kpj|pantai|gleneagles|sunway\s*medical|blood\s*test|consultation|x-ray|medic)\b/i },
  { category: "Vaccination", keywords: /\b(vaccine|vaccination|immunization|flu\s*shot)\b/i },
  { category: "Sports Equipment", keywords: /\b(decathlon|sports\s*direct|al-?ikhsan|badminton|racket|shuttlecock|dumbell|treadmill|sport)\b/i },
  { category: "Books", keywords: /\b(popular\s*book|kinokuniya|mph|bookxcess|bookstore|book\s*store|stationery)\b/i },
  { category: "Clothes", keywords: /\b(uniqlo|h&m|zara|cotton\s*on|padini|brands\s*outlet|parkson|apparel|shirt|trouser|jeans|dress)\b/i },
  { category: "Phone bills", keywords: /\b(maxis|celcom|digi|u\s*mobile|unifi|time\s*dotcom|postpaid|prepaid|telco)\b/i },
  { category: "Insurance", keywords: /\b(prudential|aia|great\s*eastern|allianz|zurich|tokio\s*marine|takaful|insurance)\b/i },
  { category: "Household groceries", keywords: /\b(jaya\s*grocer|village\s*grocer|lotus|tesco|aeon|mydin|giant|99\s*speedmart|speedmart|kk\s*mart|econsave|nsk|familymart|7-?eleven|guardian|watsons|supermarket|hypermarket|grocery|detergent|tissue)\b/i },
  { category: "Personal spending & care", keywords: /\b(salon|barber|haircut|spa|massage|sephora|skincare|facial|manicure)\b/i },
  { category: "Children education expenses", keywords: /\b(tuition|tadika|kindergarten|kumon|school\s*fee)\b/i },
  { category: "Gifts/ Donations", keywords: /\b(donation|charity|florist|bouquet|gift\s*shop)\b/i },
  { category: "Meals", keywords: /\b(restoran|restaurant|cafe|kopitiam|bistro|mamak|mcdonald|kfc|starbucks|zus|tealive|mixue|secret\s*recipe|nando|sushi|ramen|dim\s*sum|bakery|grabfood|foodpanda|dine\s*in|take\s*away|nasi|mee|kopi|teh|latte|espresso|food|beverage)\b/i },
];

// Parse OCR text from a Malaysian/general receipt
const parseReceiptText = (text: string) => {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let detectedAmount: string | null = null;
  let detectedDate: string | null = null;
  let detectedDesc: string | null = null;
  let detectedCategory: string | null = null;
  let detectedReceiptNo: string | null = null;

  // Receipt / Invoice number detection
  for (const line of lines) {
    const rm = line.match(/(?:receipt|rcpt|inv(?:oice)?|bill|doc|ref)\s*(?:no\.?|#|:)?\s*[:#-]?\s*([A-Z0-9][A-Z0-9\-\/]{3,20})/i);
    if (rm) {
      detectedReceiptNo = rm[1].trim();
      break;
    }
  }

  // 0. Category detection
  for (const rule of RECEIPT_CATEGORY_RULES) {
    if (rule.keywords.test(text) && EXPENSE_CATEGORIES.includes(rule.category)) {
      detectedCategory = rule.category;
      break;
    }
  }

  // 1. Merchant / Description: first line with >=3 letters and not just numbers/symbols
  for (const line of lines.slice(0, 5)) {
    if (/[a-zA-Z]{3,}/.test(line) && !/^(tax|invoice|receipt|welcome|tel|no\.|date|gst|sst)/i.test(line)) {
      detectedDesc = line.replace(/[^a-zA-Z0-9 &.,'-]/g, '').trim().slice(0, 45);
      if (detectedDesc.length >= 3) break;
    }
  }

  // 2. Date detection (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD)
  for (const line of lines) {
    const dmy = line.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2}|\d{2})\b/);
    if (dmy) {
      const day = dmy[1].padStart(2, '0');
      const month = dmy[2].padStart(2, '0');
      const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
      const mNum = parseInt(month, 10);
      const dNum = parseInt(day, 10);
      if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
        detectedDate = `${year}-${month}-${day}`;
        break;
      }
    }
    const ymd = line.match(/\b(20\d{2})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
    if (ymd) {
      detectedDate = `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
      break;
    }
  }

  // 3. Total amount detection
  const totalRegex = /(?:grand\s*total|net\s*total|total\s*amt|total\s*amount|amount\s*due|total\s*incl|total\b|payable)[^0-9\n]*?(?:rm|myr)?\s*(\d{1,6}(?:,\d{3})*\.\d{2})/i;
  let totalMatches: number[] = [];
  for (const line of lines) {
    if (/sub\s*-?\s*total|saving|discount|change|cash\s*tendered/i.test(line)) continue;
    const m = line.match(totalRegex);
    if (m) {
      const val = parseFloat(m[1].replace(/,/g, ''));
      if (!isNaN(val) && val > 0) totalMatches.push(val);
    }
  }
  if (totalMatches.length > 0) {
    detectedAmount = totalMatches[totalMatches.length - 1].toFixed(2);
  } else {
    // Fallback: largest decimal amount on receipt
    const allAmounts = text.match(/\b\d{1,5}\.\d{2}\b/g);
    if (allAmounts && allAmounts.length > 0) {
      const nums = allAmounts.map(a => parseFloat(a)).filter(n => n > 0 && n < 50000);
      if (nums.length > 0) {
        detectedAmount = Math.max(...nums).toFixed(2);
      }
    }
  }

  return { detectedAmount, detectedDate, detectedDesc, detectedCategory, detectedReceiptNo };
};

export const ExpensesView: React.FC = () => {
  const { data, addTransaction, deleteTransaction, updateTransaction, addTransactionCategory, renameTransactionCategory, deleteTransactionCategory, exportDataCSV } = useApp();
  
  // Transaction Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(true);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState(''); // New: For "Others" free text
  const [inputDate, setInputDate] = useState(getLocalDateStr());
  const prevCategoryRef = useRef<string>(EXPENSE_CATEGORIES[0]);

  // Calculator Modal State
  const [showCalc, setShowCalc] = useState(false);
  const [calcExpr, setCalcExpr] = useState('');

  // Receipt OCR State (no image stored)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [ocrRawText, setOcrRawText] = useState<string | null>(null);
  const [showRawOcr, setShowRawOcr] = useState(false);

  // History Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCat, setFilterCat] = useState('All');

  // Manage Categories Modal
  const [showManageCats, setShowManageCats] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');

  // Category Totals Card State
  const [showCatSummary, setShowCatSummary] = useState(false);
  const [catSummaryType, setCatSummaryType] = useState<'expense' | 'income'>('expense');
  
  // Tax Relief Extended State
  const [isTaxRelief, setIsTaxRelief] = useState(false);
  const [receiptNumber, setReceiptNumber] = useState('');
  const [hasEInvoice, setHasEInvoice] = useState(false);
  const [pendingReceiptImage, setPendingReceiptImage] = useState<string | null>(null);
  const [pendingReceiptImage2, setPendingReceiptImage2] = useState<string | null>(null);
  const [viewingReceiptTx, setViewingReceiptTx] = useState<Transaction | null>(null);
  const [cropSession, setCropSession] = useState<{ src: string; target: 'scan' | 'photo1' | 'photo2' } | null>(null);
  const taxReceiptInputRef = useRef<HTMLInputElement | null>(null);
  const taxReceiptInputRef2 = useRef<HTMLInputElement | null>(null);

  // Cycle Mode State
  const [cycleMode, setCycleMode] = useState<'fiscal' | 'year' | 'custom'>('fiscal');
  const [viewYear, setViewYear] = useState<number>(new Date().getFullYear());
  const [customRange, setCustomRange] = useState({ start: '', end: '' });
  
  // Default Calendar Month State (1st to end of month)
  const [viewMonth, setViewMonth] = useState(getLocalMonthStr());

  // Helper to calculate calendar month range (1st to last day of month)
  const getFiscalRange = (monthStr: string) => {
      const [year, month] = monthStr.split('-').map(Number);
      const lastDay = new Date(year, month, 0).getDate();
      const mm = String(month).padStart(2, '0');
      return { 
          start: `${year}-${mm}-01`, 
          end: `${year}-${mm}-${String(lastDay).padStart(2, '0')}` 
      };
  };

  // Update category options when type changes
  useEffect(() => {
      // Only reset if not editing (or if editing but type mismatches which shouldn't happen usually)
      if (!editingId) {
          setCategory(type === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
          setCustomCategory('');
          if (type === 'income') setIsTaxRelief(false);
      }
  }, [type, editingId]);

  // Handle Default Amounts for specific recording-only income categories (pre-populated, editable)
  // & PCB Logic
  useEffect(() => {
      const prevCat = prevCategoryRef.current;
      prevCategoryRef.current = category;
      if (editingId) return;

      if (category === "Mobile phone allowances") {
          if (!amount || prevCat === "Transportation allowance") {
              setAmount("150");
          }
      } else if (category === "Transportation allowance") {
          if (!amount || prevCat === "Mobile phone allowances") {
              setAmount("2000");
          }
      } else {
          if ((prevCat === "Mobile phone allowances" && amount === "150") ||
              (prevCat === "Transportation allowance" && amount === "2000")) {
              setAmount("");
          }
      }

      if (category === "PCB") {
          // PCB specific logic: Auto check Tax Relief (for sync) and it is Excluded (handled in submit)
          setIsTaxRelief(true);
      }
  }, [category, editingId]);

  // Handle Cycle Mode Toggle
  const toggleCycleMode = (mode: 'fiscal' | 'year' | 'custom') => {
      setCycleMode(mode);
      if (mode === 'custom') {
          const currentFiscal = getFiscalRange(viewMonth);
          setCustomRange(currentFiscal);
      }
  };

  // Calculate Active Date Range
  const cycleRange = useMemo(() => {
    if (cycleMode === 'custom') {
        return { start: customRange.start, end: customRange.end };
    }
    if (cycleMode === 'year') {
        return { start: `${viewYear}-01-01`, end: `${viewYear}-12-31` };
    }
    return getFiscalRange(viewMonth);
  }, [viewMonth, viewYear, cycleMode, customRange]);

  // Helper for human readable range (local date safe)
  const formatRange = (range: {start: string, end: string}) => {
    if (!range.start || !range.end) return "Select Date Range";
    const [sy, sm, sd] = range.start.split('-').map(Number);
    const [ey, em, ed] = range.end.split('-').map(Number);
    const s = new Date(sy, sm - 1, sd);
    const e = new Date(ey, em - 1, ed);
    return `${s.toLocaleDateString(undefined, {month:'short', day:'numeric'})} - ${e.toLocaleDateString(undefined, {month:'short', day:'numeric', year: '2-digit'})}`;
  };

  const filteredTransactions = useMemo(() => {
    if (!cycleRange.start || !cycleRange.end) return [];
    return data.transactions.filter(t => t.date >= cycleRange.start && t.date <= cycleRange.end);
  }, [data.transactions, cycleRange]);

  const displayedTransactions = useMemo(() => {
    return filteredTransactions
      .filter(t => {
        if (filterCat !== 'All' && t.category !== filterCat) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [filteredTransactions, filterCat, searchQuery]);

  const monthlyStats = useMemo(() => {
    // Only calculate using actual transactions (not excluded ones)
    const activeTrans = filteredTransactions.filter(t => !t.isExcludedFromBalance);
    const income = activeTrans.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);
    const expense = activeTrans.filter(t => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);
    return { income, expense, balance: income - expense };
  }, [filteredTransactions]);

  const categorySummaryList = useMemo(() => {
    const items = filteredTransactions.filter(t => t.type === catSummaryType);
    const map: Record<string, { total: number; count: number; isExcluded: boolean }> = {};
    let activeTotal = 0;
    items.forEach(t => {
      if (!map[t.category]) {
        map[t.category] = { total: 0, count: 0, isExcluded: !!t.isExcludedFromBalance };
      }
      map[t.category].total += t.amount;
      map[t.category].count += 1;
      if (!t.isExcludedFromBalance) activeTotal += t.amount;
    });
    const denom = activeTotal > 0 ? activeTotal : items.reduce((s, t) => s + t.amount, 0);
    return Object.entries(map)
      .map(([cat, info]) => ({
        category: cat,
        total: info.total,
        count: info.count,
        isExcluded: info.isExcluded,
        pct: denom > 0 ? Math.min(100, Math.round((info.total / denom) * 100)) : 0
      }))
      .sort((a, b) => b.total - a.total);
  }, [filteredTransactions, catSummaryType]);

  const expenseRatio = monthlyStats.income > 0 ? (monthlyStats.expense / monthlyStats.income) : 0;
  const isWarning = expenseRatio >= 0.8;

  const resetForm = () => {
      setEditingId(null);
      setAmount('');
      setDescription('');
      setCategory(type === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
      setCustomCategory('');
      setIsTaxRelief(false);
      setReceiptNumber('');
      setHasEInvoice(false);
      setPendingReceiptImage(null);
      setPendingReceiptImage2(null);
      setInputDate(getLocalDateStr());
      setScanStatus(null);
      setOcrRawText(null);
      setShowRawOcr(false);
  };

  // Run OCR on a cropped receipt dataUrl
  const runReceiptOCR = async (croppedDataUrl: string) => {
      setPendingReceiptImage(croppedDataUrl);
      const Tesseract = (window as any).Tesseract;
      if (!Tesseract) {
          setScanStatus('Receipt cropped. OCR library not loaded (check internet for first load).');
          return;
      }

      setIsScanning(true);
      setScanStatus('Reading cropped receipt...');
      setOcrRawText(null);

      try {
          const result = await Tesseract.recognize(croppedDataUrl, 'eng');
          const text: string = result?.data?.text || '';
          setOcrRawText(text);

          const { detectedAmount, detectedDate, detectedDesc, detectedCategory, detectedReceiptNo } = parseReceiptText(text);
          setType('expense');
          setIsFormOpen(true);
          if (detectedAmount) setAmount(detectedAmount);
          if (detectedDate) setInputDate(detectedDate);
          if (detectedDesc) setDescription(detectedDesc);
          if (detectedCategory) setCategory(detectedCategory);
          if (detectedReceiptNo) setReceiptNumber(detectedReceiptNo);

          if (detectedAmount || detectedDate || detectedDesc || detectedCategory) {
              setScanStatus(`Detected${detectedAmount ? ` RM ${detectedAmount}` : ''}${detectedDesc ? ` • ${detectedDesc}` : ''}${detectedCategory ? ` • ${detectedCategory}` : ''}. Check "Eligible for Tax Relief" to keep receipt photo for LHDN.`);
          } else {
              setScanStatus('Could not auto-detect total. Tap "View text" to check.');
          }
      } catch (err) {
          console.error('Receipt OCR error:', err);
          setScanStatus('Failed to scan receipt. Please enter manually.');
      } finally {
          setIsScanning(false);
      }
  };

  // Receipt Camera / Upload Handler -> opens Crop Modal first
  const handleReceiptScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
          const previewUrl = await compressReceiptImage(file, 1800, 0.9);
          setCropSession({ src: previewUrl, target: 'scan' });
      } catch (err) {
          console.error('Failed to open receipt for crop', err);
      }
  };

  const handleDownloadJpg = (dataUrl: string, filename: string) => {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      a.click();
  };

  // Calculator Helpers
  const openCalculator = () => {
      setCalcExpr(amount ? amount : '');
      setShowCalc(true);
  };

  const handleCalcPress = (val: string) => {
      if (val === 'C') {
          setCalcExpr('');
      } else if (val === '⌫') {
          setCalcExpr(prev => prev.slice(0, -1));
      } else if (val === '=') {
          const res = evaluateExpression(calcExpr);
          if (res !== null) setCalcExpr(res.toString());
      } else {
          setCalcExpr(prev => prev + val);
      }
  };

  const applyCalcResult = () => {
      const res = evaluateExpression(calcExpr);
      if (res !== null) {
          setAmount(res.toFixed(2));
      } else if (calcExpr && !isNaN(parseFloat(calcExpr))) {
          setAmount(parseFloat(calcExpr).toFixed(2));
      }
      setShowCalc(false);
  };

  const handleEdit = (t: Transaction) => {
      setEditingId(t.id);
      setType(t.type);
      
      const isStandard = (t.type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).includes(t.category);
      if (isStandard && t.category !== 'Others') {
          setCategory(t.category);
          setCustomCategory('');
      } else {
          setCategory('Others');
          setCustomCategory(t.category);
      }

      setAmount(t.amount.toString());
      setDescription(t.description);
      setInputDate(t.date);
      setIsTaxRelief(t.isTaxRelief || false);
      setReceiptNumber(t.receiptNumber || '');
      setHasEInvoice(t.hasEInvoice || false);
      setPendingReceiptImage(t.receiptImage || null);
      setPendingReceiptImage2(t.receiptImage2 || null);
      setIsFormOpen(true);
      
      // Scroll to top to see form
      window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount) return;
    
    // Determine final category name
    const finalCategory = (category === 'Others' && customCategory.trim()) ? customCategory.trim() : category;

    // Check if recording only (PCB is now in this list)
    const isExcluded = EXCLUDED_FROM_BALANCE_CATEGORIES.includes(finalCategory);

    const payload: Transaction = {
      id: editingId || Date.now().toString(),
      date: inputDate,
      description: description || finalCategory, 
      amount: parseFloat(amount),
      category: finalCategory,
      type,
      isTaxRelief: type === 'expense' ? isTaxRelief : false,
      isExcludedFromBalance: isExcluded,
      receiptNumber: (type === 'expense' && isTaxRelief) ? receiptNumber : undefined,
      hasEInvoice: (type === 'expense' && isTaxRelief) ? hasEInvoice : undefined,
      receiptImage: (type === 'expense' && isTaxRelief && pendingReceiptImage) ? pendingReceiptImage : undefined,
      receiptImage2: (type === 'expense' && isTaxRelief && pendingReceiptImage2) ? pendingReceiptImage2 : undefined
    };

    if (editingId) {
        updateTransaction(payload);
    } else {
        addTransaction(payload);
    }
    
    resetForm();
  };

  const handleDownload = () => {
      const csv = exportDataCSV('expenses');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `expenses_backup_${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
  }

  const changeViewMonth = (delta: number) => {
      if (cycleMode === 'custom') return;
      const [y, m] = viewMonth.split('-').map(Number);
      const newDate = new Date(y, m - 1 + delta, 1);
      setViewMonth(getLocalMonthStr(newDate));
  };

  const categoryOptions = type === 'expense'
    ? (data.expenseCategories && data.expenseCategories.length > 0 ? data.expenseCategories : EXPENSE_CATEGORIES)
    : (data.incomeCategories && data.incomeCategories.length > 0 ? data.incomeCategories : INCOME_CATEGORIES);

  // Dropdown Helpers
  const [selectedYearStr, selectedMonthStr] = viewMonth.split('-');
  const MONTH_NAMES = [
      "January", "February", "March", "April", "May", "June", 
      "July", "August", "September", "October", "November", "December"
  ];

  return (
    <div className="space-y-6 pb-24">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Expenses</h1>
        <button onClick={handleDownload} className="p-2 bg-gray-100 rounded-full text-gray-600">
            <Download size={20} />
        </button>
      </div>

      {/* Cycle Selector */}
      <div className="bg-white p-3 rounded-xl shadow-sm border border-gray-100 space-y-3">
        <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
                 <button 
                    onClick={() => toggleCycleMode('fiscal')}
                    className={`text-xs px-2.5 py-1.5 rounded-lg border ${cycleMode === 'fiscal' ? 'bg-ios-blue text-white border-ios-blue' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
                 >
                    Month
                 </button>
                 <button 
                    onClick={() => toggleCycleMode('year')}
                    className={`text-xs px-2.5 py-1.5 rounded-lg border ${cycleMode === 'year' ? 'bg-ios-blue text-white border-ios-blue' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
                 >
                    Year
                 </button>
                 <button 
                    onClick={() => toggleCycleMode('custom')}
                    className={`text-xs px-2.5 py-1.5 rounded-lg border ${cycleMode === 'custom' ? 'bg-ios-blue text-white border-ios-blue' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
                 >
                    Custom
                 </button>
            </div>
            {cycleMode === 'fiscal' && (
                 <span className="text-[10px] text-gray-400 uppercase tracking-wider font-bold">1st - End</span>
            )}
            {cycleMode === 'year' && (
                 <span className="text-[10px] text-gray-400 uppercase tracking-wider font-bold">Jan - Dec</span>
            )}
        </div>

        {cycleMode === 'fiscal' ? (
            <div className="flex items-center justify-between bg-gray-50 rounded-lg p-1 gap-2">
                <button onClick={() => changeViewMonth(-1)} className="p-2 hover:bg-white rounded-md text-gray-500 flex-shrink-0"><ChevronLeft size={20}/></button>
                
                {/* Dropdowns for Month and Year */}
                <div className="flex gap-2 flex-1 justify-center">
                    <div className="relative flex-1 max-w-[140px]">
                        <select 
                            value={selectedMonthStr} 
                            onChange={e => setViewMonth(`${selectedYearStr}-${e.target.value}`)}
                            className="w-full appearance-none bg-transparent text-gray-800 font-bold text-sm py-2 pl-2 pr-6 text-center focus:outline-none cursor-pointer"
                        >
                            {MONTH_NAMES.map((m, i) => {
                                const val = (i + 1).toString().padStart(2, '0');
                                return <option key={val} value={val}>{m}</option>
                            })}
                        </select>
                         <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center text-gray-500">
                            <ChevronDown size={12}/>
                        </div>
                    </div>
                    <div className="relative w-20">
                         <select 
                            value={selectedYearStr} 
                            onChange={e => setViewMonth(`${e.target.value}-${selectedMonthStr}`)}
                            className="w-full appearance-none bg-transparent text-gray-800 font-bold text-sm py-2 pl-2 pr-6 text-center focus:outline-none cursor-pointer"
                        >
                            {(() => {
                                const currentY = new Date().getFullYear();
                                const selectedY = parseInt(selectedYearStr, 10) || currentY;
                                const minY = Math.min(2020, selectedY);
                                const maxY = Math.max(2050, currentY + 15, selectedY + 5);
                                const years = [];
                                for (let y = minY; y <= maxY; y++) years.push(y);
                                return years.map(y => <option key={y} value={y}>{y}</option>);
                            })()}
                        </select>
                         <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center text-gray-500">
                            <ChevronDown size={12}/>
                        </div>
                    </div>
                </div>

                <button onClick={() => changeViewMonth(1)} className="p-2 hover:bg-white rounded-md text-gray-500 flex-shrink-0"><ChevronRight size={20}/></button>
            </div>
        ) : cycleMode === 'year' ? (
            <div className="flex items-center justify-between bg-gray-50 p-1 rounded-lg">
                <button onClick={() => setViewYear(y => y - 1)} className="p-2 hover:bg-white rounded-md text-gray-500 flex-shrink-0"><ChevronLeft size={20}/></button>
                <div className="relative w-28">
                    <select
                        value={viewYear}
                        onChange={e => setViewYear(parseInt(e.target.value, 10))}
                        className="w-full appearance-none bg-transparent text-gray-800 font-bold text-sm py-2 pl-2 pr-6 text-center focus:outline-none cursor-pointer"
                    >
                        {(() => {
                            const currentY = new Date().getFullYear();
                            const minY = Math.min(2020, viewYear);
                            const maxY = Math.max(2050, currentY + 15, viewYear + 5);
                            const years = [];
                            for (let y = minY; y <= maxY; y++) years.push(y);
                            return years.map(y => <option key={y} value={y}>{y}</option>);
                        })()}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-1 flex items-center text-gray-500">
                        <ChevronDown size={12}/>
                    </div>
                </div>
                <button onClick={() => setViewYear(y => y + 1)} className="p-2 hover:bg-white rounded-md text-gray-500 flex-shrink-0"><ChevronRight size={20}/></button>
            </div>
        ) : (
            <div className="grid grid-cols-2 gap-2">
                <div>
                    <label className="text-[10px] text-gray-400 uppercase font-bold block mb-1">From</label>
                    <input type="date" value={customRange.start} onChange={e => setCustomRange({...customRange, start: e.target.value})} className="w-full text-xs bg-gray-50 border border-gray-200 rounded p-2"/>
                </div>
                <div>
                    <label className="text-[10px] text-gray-400 uppercase font-bold block mb-1">To</label>
                    <input type="date" value={customRange.end} onChange={e => setCustomRange({...customRange, end: e.target.value})} className="w-full text-xs bg-gray-50 border border-gray-200 rounded p-2"/>
                </div>
            </div>
        )}
        
        <div className="text-center border-t border-gray-100 pt-2">
             <span className="text-xs text-gray-500 font-medium">Active Range: {formatRange(cycleRange)}</span>
        </div>
      </div>

      {/* Summary Card */}
      <Card className="bg-gradient-to-br from-ios-bg to-white">
        <div className="grid grid-cols-3 gap-4 text-center">
            <div>
                <p className="text-xs text-gray-500 uppercase">Net Income</p>
                <p className="text-lg font-bold text-green-600">+{monthlyStats.income.toFixed(2)}</p>
            </div>
            <div>
                <p className="text-xs text-gray-500 uppercase">Expense</p>
                <p className="text-lg font-bold text-red-600">-{monthlyStats.expense.toFixed(2)}</p>
            </div>
            <div>
                <p className="text-xs text-gray-500 uppercase">Balance</p>
                <p className={`text-lg font-bold ${monthlyStats.balance >= 0 ? 'text-gray-800' : 'text-red-600'}`}>
                    {monthlyStats.balance.toFixed(2)}
                </p>
            </div>
        </div>
        {isWarning && (
            <div className="mt-4 bg-orange-50 border border-orange-200 rounded-lg p-3 flex items-center gap-2 text-orange-700 text-sm">
                <AlertTriangle size={16} />
                <span>Warning: Expenses have exceeded 80% of net income!</span>
            </div>
        )}
      </Card>

      {/* Category Totals Card (Expense / Income per Category) */}
      <Card
        title="Category Totals"
        action={
          <button
            type="button"
            onClick={() => setShowCatSummary(v => !v)}
            className="text-xs font-semibold text-ios-blue flex items-center gap-1"
          >
            <span>{showCatSummary ? 'Hide' : `View (${filteredTransactions.length})`}</span>
            {showCatSummary ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        }
      >
        {!showCatSummary ? (
          <p className="text-xs text-gray-400">Tap View to see total income & expenses by category for this period.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCatSummaryType('expense')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${catSummaryType === 'expense' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'}`}
              >
                Expenses
              </button>
              <button
                type="button"
                onClick={() => setCatSummaryType('income')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${catSummaryType === 'income' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}
              >
                Income
              </button>
            </div>
            {categorySummaryList.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-3">No {catSummaryType} transactions in this period.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {categorySummaryList.map(item => {
                  const isActiveFilter = filterCat === item.category;
                  return (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => setFilterCat(isActiveFilter ? 'All' : item.category)}
                      className={`w-full text-left p-2 rounded-lg border transition-colors ${isActiveFilter ? 'bg-blue-50 border-ios-blue' : 'bg-gray-50/70 border-gray-100 hover:bg-gray-100'}`}
                    >
                      <div className="flex justify-between items-center text-xs mb-1">
                        <span className="font-semibold text-gray-800 truncate pr-2">
                          {item.category} <span className="text-gray-400 font-normal">({item.count})</span>
                          {item.isExcluded && <span className="ml-1 text-[9px] bg-gray-200 text-gray-600 px-1 rounded">Info</span>}
                        </span>
                        <span className={`font-bold flex-shrink-0 ${catSummaryType === 'income' ? 'text-green-600' : 'text-red-600'}`}>
                          {catSummaryType === 'income' ? '+' : '-'}{item.total.toFixed(2)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-gray-200/70 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${catSummaryType === 'income' ? 'bg-green-500' : 'bg-red-400'}`}
                          style={{ width: `${item.pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Input Form */}
      <Card
        title={editingId ? "Edit Transaction" : "New Transaction"}
        action={
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptScan}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isScanning}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-ios-blue/10 text-ios-blue text-xs font-semibold hover:bg-ios-blue/20 transition-colors disabled:opacity-50"
              title="Snap receipt to auto-fill expense"
            >
              {isScanning ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
              <span>{isScanning ? 'Scanning...' : 'Scan Receipt'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsFormOpen(prev => !prev)}
              className="p-1 text-gray-400 hover:text-gray-600 rounded"
              aria-label="Toggle form"
            >
              {isFormOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
          </div>
        }
      >
        {scanStatus && (
          <div className="mb-3 bg-blue-50 border border-blue-200 rounded-lg p-2.5 text-xs text-blue-800 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span>{scanStatus}</span>
              <div className="flex items-center gap-2 flex-shrink-0">
                {ocrRawText && (
                  <button type="button" onClick={() => setShowRawOcr(v => !v)} className="underline font-semibold">
                    {showRawOcr ? 'Hide text' : 'View text'}
                  </button>
                )}
                <button type="button" onClick={() => { setScanStatus(null); setOcrRawText(null); }} className="text-blue-500">
                  <X size={14} />
                </button>
              </div>
            </div>
            {showRawOcr && ocrRawText && (
              <pre className="text-[10px] bg-white/80 p-2 rounded border border-blue-100 max-h-28 overflow-y-auto whitespace-pre-wrap text-gray-700">{ocrRawText}</pre>
            )}
          </div>
        )}

        {isFormOpen && (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex gap-2">
                <button type="button" onClick={() => setType('expense')} className={`flex-1 py-2 rounded-lg text-sm font-medium ${type === 'expense' ? 'bg-red-100 text-red-700 ring-2 ring-red-500 ring-offset-1' : 'bg-gray-50 text-gray-600'}`}>Expense</button>
                <button type="button" onClick={() => setType('income')} className={`flex-1 py-2 rounded-lg text-sm font-medium ${type === 'income' ? 'bg-green-100 text-green-700 ring-2 ring-green-500 ring-offset-1' : 'bg-gray-50 text-gray-600'}`}>Income</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div>
                   <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Date</label>
                   <input 
                      type="date" 
                      value={inputDate} 
                      onChange={e => setInputDate(e.target.value)} 
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-ios-blue focus:ring-1 focus:ring-ios-blue text-sm"
                      required
                   />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Amount</label>
                   <div className="flex items-center gap-1.5">
                     <input
                        type="number"
                        step="0.01"
                        value={amount}
                        onChange={e => setAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-ios-blue focus:ring-1 focus:ring-ios-blue text-sm"
                        required
                     />
                     <button
                        type="button"
                        onClick={openCalculator}
                        className="p-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg border border-gray-200 flex-shrink-0"
                        title="Open Calculator"
                     >
                        <Calculator size={18} />
                     </button>
                   </div>
                </div>
            </div>
            <Input value={description} onChange={e => setDescription(e.target.value)} label="Description" placeholder={type === 'income' ? 'e.g. Salary' : 'e.g. Lunch'} />
            
            <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider">Category</label>
                  <button
                    type="button"
                    onClick={() => setShowManageCats(true)}
                    className="text-[11px] font-semibold text-ios-blue hover:underline"
                  >
                    + Add / Edit
                  </button>
                </div>
                <Select value={category} onChange={e => setCategory(e.target.value)} className="mb-0">
                    {categoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                </Select>
                {category === 'Others' && (
                    <div className="mt-2 animate-fadeIn">
                        <Input 
                            value={customCategory} 
                            onChange={e => setCustomCategory(e.target.value)} 
                            placeholder="Enter custom category name..."
                            autoFocus
                        />
                    </div>
                )}
            </div>

            {(EXCLUDED_FROM_BALANCE_CATEGORIES.includes(category) || category === 'PCB') && (
                <div className="bg-blue-50 p-2 rounded text-xs text-blue-700 flex items-start gap-2">
                    <Info size={14} className="mt-0.5 flex-shrink-0"/>
                    <span>This item is for <strong>recording only</strong>. It will be synced to Stats/Tax but will NOT affect your current wallet balance.</span>
                </div>
            )}

            {type === 'expense' && (
              <div className="bg-gray-50 p-3 rounded-lg space-y-3 border border-gray-100">
                  <div className="flex items-center gap-2">
                     <input 
                        type="checkbox" 
                        id="taxRelief" 
                        checked={isTaxRelief} 
                        onChange={e => setIsTaxRelief(e.target.checked)}
                        className="w-5 h-5 rounded text-ios-blue focus:ring-ios-blue border-gray-300"
                     />
                     <label htmlFor="taxRelief" className="text-sm font-medium text-gray-700 select-none">Eligible for Tax Relief / Tax Info</label>
                  </div>
                  
                  {isTaxRelief && (
                      <div className="pl-7 space-y-3 animate-fadeIn">
                          <Input 
                            label="Receipt #" 
                            value={receiptNumber} 
                            onChange={e => setReceiptNumber(e.target.value)} 
                            placeholder="Optional"
                            className="bg-white"
                          />
                          <div className="flex items-center gap-2">
                                <input 
                                    type="checkbox" 
                                    checked={hasEInvoice} 
                                    onChange={e => setHasEInvoice(e.target.checked)} 
                                    id="inv" 
                                    className="w-4 h-4 rounded text-ios-blue"
                                />
                                <label htmlFor="inv" className="text-xs text-gray-600">E-Invoice Obtained</label>
                          </div>
                          {/* LHDN Tax Relief Receipt Image (saved only when Tax Relief is checked) */}
                          <div className="pt-1 space-y-2">
                            <input
                              ref={taxReceiptInputRef}
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (!f) return;
                                const previewUrl = await compressReceiptImage(f, 1800, 0.9);
                                setCropSession({ src: previewUrl, target: 'photo1' });
                              }}
                              className="hidden"
                            />
                            <input
                              ref={taxReceiptInputRef2}
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (!f) return;
                                const previewUrl = await compressReceiptImage(f, 1800, 0.9);
                                setCropSession({ src: previewUrl, target: 'photo2' });
                              }}
                              className="hidden"
                            />
                            {pendingReceiptImage ? (
                              <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-lg p-2">
                                <img src={pendingReceiptImage} alt="Tax receipt 1" className="w-10 h-10 object-cover rounded border border-gray-200" />
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-semibold text-emerald-700">Photo 1 attached</p>
                                  <p className="text-[10px] text-gray-400">Saved for LHDN audit</p>
                                </div>
                                <button type="button" onClick={() => setCropSession({ src: pendingReceiptImage, target: 'photo1' })} className="text-xs text-ios-blue px-1">Crop</button>
                                <button type="button" onClick={() => setPendingReceiptImage(null)} className="text-xs text-red-500 px-1">Remove</button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => taxReceiptInputRef.current?.click()}
                                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-dashed border-gray-300 bg-white text-xs font-medium text-gray-600 hover:border-ios-blue hover:text-ios-blue"
                              >
                                <ImageIcon size={14} /> Attach Receipt Photo 1 (Crop & Enhance)
                              </button>
                            )}

                            {/* Optional 2nd Photo */}
                            {pendingReceiptImage2 ? (
                              <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-lg p-2">
                                <img src={pendingReceiptImage2} alt="Tax receipt 2" className="w-10 h-10 object-cover rounded border border-gray-200" />
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-semibold text-emerald-700">Photo 2 attached</p>
                                  <p className="text-[10px] text-gray-400">Page 2 / Official receipt</p>
                                </div>
                                <button type="button" onClick={() => setCropSession({ src: pendingReceiptImage2, target: 'photo2' })} className="text-xs text-ios-blue px-1">Crop</button>
                                <button type="button" onClick={() => setPendingReceiptImage2(null)} className="text-xs text-red-500 px-1">Remove</button>
                              </div>
                            ) : pendingReceiptImage && (
                              <button
                                type="button"
                                onClick={() => taxReceiptInputRef2.current?.click()}
                                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-dashed border-gray-300 bg-white text-[11px] font-medium text-gray-500 hover:border-ios-blue hover:text-ios-blue"
                              >
                                <Plus size={12} /> Add 2nd Photo (Page 2 / Official Receipt)
                              </button>
                            )}
                          </div>
                      </div>
                  )}
              </div>
            )}

            <div className="flex gap-2">
                {editingId && (
                    <Button type="button" variant="secondary" onClick={resetForm} className="flex-1">Cancel</Button>
                )}
                <Button type="submit" className="flex-1 flex items-center justify-center gap-2">
                    {editingId ? <Save size={18}/> : <Plus size={18} />} 
                    {editingId ? "Update Transaction" : "Add Transaction"}
                </Button>
            </div>
        </form>
        )}
      </Card>

      {/* Recent Transactions List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-gray-700 ml-1">History ({formatRange(cycleRange)})</h3>
          <span className="text-xs text-gray-400">{displayedTransactions.length} items</span>
        </div>

        {/* Search & Category Filter */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search description..."
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-ios-blue"
            />
          </div>
          <select
            value={filterCat}
            onChange={e => setFilterCat(e.target.value)}
            className="max-w-[130px] px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-ios-blue"
          >
            <option value="All">All Categories</option>
            {Array.from(new Set(filteredTransactions.map(t => t.category))).map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {displayedTransactions.map(t => (
            <div key={t.id} className={`bg-white p-4 rounded-xl shadow-sm border ${t.isExcludedFromBalance ? 'border-dashed border-gray-300 bg-gray-50/50' : 'border-gray-100'} flex justify-between items-center group`}>
                <div className="flex items-center gap-3 overflow-hidden">
                    <div className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center ${t.isExcludedFromBalance ? 'bg-gray-200 text-gray-500' : t.type === 'income' ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>
                        {t.type === 'income' ? '+' : '-'}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className={`font-medium truncate ${t.isExcludedFromBalance ? 'text-gray-500' : 'text-gray-900'}`}>{t.description}</p>
                          {t.isTaxRelief && <Badge color="blue">Tax</Badge>}
                          {t.isExcludedFromBalance && <span className="text-[9px] uppercase font-bold bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded">Info Only</span>}
                        </div>
                        <p className="text-xs text-gray-500 truncate">{t.category} • {t.date}</p>
                        {t.isTaxRelief && (t.receiptNumber || t.hasEInvoice) && (
                            <p className="text-[10px] text-gray-400 mt-0.5 flex gap-2">
                                {t.receiptNumber && <span>Ref: {t.receiptNumber}</span>}
                                {t.hasEInvoice && <span className="text-green-600 flex items-center gap-0.5"><FileText size={8}/> E-Inv</span>}
                            </p>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                    <span className={`font-semibold ${t.isExcludedFromBalance ? 'text-gray-400' : t.type === 'income' ? 'text-green-600' : 'text-gray-900'}`}>
                        {t.type === 'income' ? '+' : '-'}{t.amount.toFixed(2)}
                    </span>
                    <div className="flex gap-1">
                        {t.receiptImage && (
                          <button
                            type="button"
                            onClick={() => setViewingReceiptTx(t)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded transition-colors"
                            title="View / Print Tax Receipt"
                          >
                            <ImageIcon size={16} />
                          </button>
                        )}
                        <button onClick={() => handleEdit(t)} className="p-1.5 text-gray-300 hover:text-blue-500 hover:bg-blue-50 rounded transition-colors">
                            <Edit2 size={16} />
                        </button>
                        <button onClick={() => { if (window.confirm(`Delete "${t.description || t.category}" (${t.amount.toFixed(2)})?`)) deleteTransaction(t.id); }} className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors">
                            <Trash2 size={16} />
                        </button>
                    </div>
                </div>
            </div>
        ))}
        {displayedTransactions.length === 0 && (
            <p className="text-center text-gray-400 py-8">No transactions for this period.</p>
        )}
      </div>

      {/* Inline Calculator Modal */}
      {showCalc && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-gray-700 flex items-center gap-1.5">
                <Calculator size={16} className="text-ios-blue" /> Calculator
              </span>
              <button type="button" onClick={() => setShowCalc(false)} className="p-1 text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            <div className="bg-gray-100 rounded-xl p-3 text-right">
              <div className="text-xs text-gray-400 min-h-[16px] truncate">{calcExpr || '0'}</div>
              <div className="text-2xl font-bold text-gray-900">
                {(() => {
                  const preview = evaluateExpression(calcExpr);
                  return preview !== null ? preview.toFixed(2) : (calcExpr || '0.00');
                })()}
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {['7','8','9','÷','4','5','6','×','1','2','3','-','C','0','.','+'].map(key => {
                const isOp = ['÷','×','-','+'].includes(key);
                const isClear = key === 'C';
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleCalcPress(key)}
                    className={`py-3 rounded-xl text-lg font-semibold active:scale-95 transition-transform ${
                      isClear ? 'bg-red-100 text-red-600' :
                      isOp ? 'bg-blue-50 text-ios-blue' :
                      'bg-gray-50 text-gray-800 hover:bg-gray-100'
                    }`}
                  >
                    {key}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleCalcPress('⌫')}
                className="py-3 rounded-xl bg-gray-100 text-gray-700 font-semibold active:scale-95"
              >
                ⌫
              </button>
              <button
                type="button"
                onClick={() => handleCalcPress('=')}
                className="py-3 rounded-xl bg-gray-200 text-gray-800 font-bold text-lg active:scale-95"
              >
                =
              </button>
              <button
                type="button"
                onClick={applyCalcResult}
                className="py-3 rounded-xl bg-ios-blue text-white font-semibold active:scale-95"
              >
                Use Amount
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Manage Expense / Income Categories Modal */}
      {showManageCats && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 space-y-3 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-gray-800">
                Manage {type === 'expense' ? 'Expense' : 'Income'} Categories
              </span>
              <button type="button" onClick={() => setShowManageCats(false)} className="p-1 text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCatInput}
                onChange={e => setNewCatInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (newCatInput.trim()) {
                      addTransactionCategory(type, newCatInput.trim());
                      setCategory(newCatInput.trim());
                      setNewCatInput('');
                    }
                  }
                }}
                placeholder={`New ${type} category name...`}
                className="flex-1 px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-ios-blue"
              />
              <button
                type="button"
                onClick={() => {
                  if (newCatInput.trim()) {
                    addTransactionCategory(type, newCatInput.trim());
                    setCategory(newCatInput.trim());
                    setNewCatInput('');
                  }
                }}
                className="px-4 py-2 bg-ios-blue text-white text-sm font-semibold rounded-lg"
              >
                Add
              </button>
            </div>
            <div className="overflow-y-auto space-y-1.5 pr-1 flex-1">
              {categoryOptions.map(cat => (
                <div key={cat} className="flex items-center justify-between bg-gray-50 border border-gray-100 rounded-lg px-3 py-2">
                  <span className="text-sm text-gray-800 truncate pr-2">{cat}</span>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const renamed = window.prompt(`Rename "${cat}" to:`, cat);
                        if (renamed && renamed.trim() && renamed.trim() !== cat) {
                          renameTransactionCategory(type, cat, renamed.trim());
                          if (category === cat) setCategory(renamed.trim());
                        }
                      }}
                      className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                      title="Rename category"
                    >
                      <Edit2 size={14} />
                    </button>
                    {categoryOptions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remove "${cat}" from ${type} categories?`)) {
                            deleteTransactionCategory(type, cat);
                            if (category === cat) {
                              const next = categoryOptions.find(c => c !== cat);
                              if (next) setCategory(next);
                            }
                          }
                        }}
                        className="p-1 text-red-500 hover:bg-red-50 rounded"
                        title="Delete category"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Receipt Viewer & Print Modal */}
      {viewingReceiptTx && (viewingReceiptTx.receiptImage || viewingReceiptTx.receiptImage2) && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-3 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <span className="font-bold text-sm text-gray-800 truncate pr-2">Tax Receipt Proof</span>
              <div className="flex items-center gap-1.5">
                {viewingReceiptTx.receiptImage && (
                  <button
                    type="button"
                    onClick={() => handleDownloadJpg(viewingReceiptTx.receiptImage!, `receipt_${viewingReceiptTx.date}_p1.jpg`)}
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
                    const imgs = [viewingReceiptTx.receiptImage, viewingReceiptTx.receiptImage2].filter(Boolean) as string[];
                    const gridStyle = imgs.length > 1
                      ? 'display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start;'
                      : 'text-align:center;';
                    const imgsHtml = `<div style="${gridStyle}">${imgs
                      .map((src, i) => `<div><p style="font-size:11px;color:#555;margin:0 0 4px;">Photo ${i + 1}</p><img src="${src}" /></div>`)
                      .join('')}</div>`;
                    w.document.write(`<!DOCTYPE html><html><head><title>Tax Receipt - ${viewingReceiptTx.date}</title><style>
                      @page{size:A4 portrait;margin:12mm;}
                      *{box-sizing:border-box;}
                      html,body{margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;color:#111;}
                      .sheet{width:100%;max-height:270mm;overflow:hidden;page-break-inside:avoid;break-inside:avoid;}
                      h2{margin:0 0 8px;font-size:16px;}
                      table{width:100%;border-collapse:collapse;margin-bottom:10px;}
                      td{padding:4px 8px;border:1px solid #d1d5db;font-size:11px;}
                      img{max-width:100%;max-height:195mm;width:auto;height:auto;object-fit:contain;border:1px solid #ccc;border-radius:4px;display:block;margin:0 auto;}
                    </style></head><body><div class="sheet"><h2>LHDN Tax Relief Receipt Proof</h2><table><tr><td><strong>Date</strong></td><td>${viewingReceiptTx.date}</td><td><strong>Amount</strong></td><td><strong>RM ${viewingReceiptTx.amount.toFixed(2)}</strong></td></tr><tr><td><strong>Category</strong></td><td>${viewingReceiptTx.category}</td><td><strong>Receipt #</strong></td><td>${viewingReceiptTx.receiptNumber || '-'}</td></tr><tr><td><strong>Description</strong></td><td>${viewingReceiptTx.description}</td><td><strong>E-Invoice</strong></td><td>${viewingReceiptTx.hasEInvoice ? 'Yes' : 'No'}</td></tr></table>${imgsHtml}</div><script>window.onload=function(){window.print();}</script></body></html>`);
                    w.document.close();
                  }}
                  className="flex items-center gap-1 px-2 py-1 bg-ios-blue text-white text-xs font-semibold rounded-lg"
                >
                  <Printer size={12} /> Print
                </button>
                <button type="button" onClick={() => setViewingReceiptTx(null)} className="p-1 text-gray-400 hover:text-gray-600">
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              <div className="text-xs bg-gray-50 p-2.5 rounded-lg border border-gray-100 space-y-1">
                <div className="flex justify-between"><span className="text-gray-500">Date:</span><span className="font-semibold">{viewingReceiptTx.date}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Category:</span><span className="font-semibold">{viewingReceiptTx.category}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Description:</span><span className="font-semibold">{viewingReceiptTx.description}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Amount:</span><span className="font-bold text-gray-900">RM {viewingReceiptTx.amount.toFixed(2)}</span></div>
                {viewingReceiptTx.receiptNumber && <div className="flex justify-between"><span className="text-gray-500">Receipt #:</span><span className="font-semibold">{viewingReceiptTx.receiptNumber}</span></div>}
              </div>
              {viewingReceiptTx.receiptImage && (
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-gray-500">Photo 1</span>
                  <img src={viewingReceiptTx.receiptImage} alt="Tax receipt 1" className="w-full rounded-lg border border-gray-200" />
                </div>
              )}
              {viewingReceiptTx.receiptImage2 && (
                <div className="space-y-1 pt-2 border-t border-gray-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-gray-500">Photo 2</span>
                    <button
                      type="button"
                      onClick={() => handleDownloadJpg(viewingReceiptTx.receiptImage2!, `receipt_${viewingReceiptTx.date}_p2.jpg`)}
                      className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1"
                    >
                      <Download size={11} /> Download JPG 2
                    </button>
                  </div>
                  <img src={viewingReceiptTx.receiptImage2} alt="Tax receipt 2" className="w-full rounded-lg border border-gray-200" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Crop & Enhance Modal */}
      {cropSession && (
        <ReceiptCropModal
          imageSrc={cropSession.src}
          title={cropSession.target === 'scan' ? 'Crop Receipt for Scan' : cropSession.target === 'photo2' ? 'Crop Photo 2' : 'Crop Receipt Photo 1'}
          onCancel={() => setCropSession(null)}
          onConfirm={(cropped) => {
            const target = cropSession.target;
            setCropSession(null);
            if (target === 'scan') {
              runReceiptOCR(cropped);
            } else if (target === 'photo1') {
              setPendingReceiptImage(cropped);
            } else {
              setPendingReceiptImage2(cropped);
            }
          }}
        />
      )}
    </div>
  );
};
