
import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { FixedDeposit, FDMaturityLog, getLocalDateStr } from '../types';
import { Card, Button, Input, Badge } from '../components/Shared';
import { Plus, Trash2, Calendar, Download, Edit2, Calculator, X, Save, TrendingUp, CheckCircle, ChevronLeft, ChevronRight, RefreshCw, LogOut } from 'lucide-react';

const addMonthsLocal = (dateStr: string, months: number): string => {
  const [y, m, d] = (dateStr || getLocalDateStr()).split('-').map(Number);
  const target = new Date(y, m - 1 + months, d);
  // Handle end-of-month overflow (e.g. Jan 31 + 1M -> Feb 28)
  if (target.getMonth() !== ((m - 1 + months) % 12 + 12) % 12) {
    target.setDate(0);
  }
  return getLocalDateStr(target);
};

const getDaysRemaining = (endDateStr: string): number => {
  const [y, m, d] = endDateStr.split('-').map(Number);
  const end = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

export const FixedDepositView: React.FC = () => {
  const { data, addFixedDeposit, updateFixedDeposit, deleteFixedDeposit, collectFixedDeposit, exportDataCSV } = useApp();
  
  const [activeView, setActiveView] = useState<'active' | 'calendar' | 'history'>('active');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showPromoModal, setShowPromoModal] = useState(false);
  const [showCollectModal, setShowCollectModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bankFilter, setBankFilter] = useState<string>('All');
  
  // Form State
  const [bank, setBank] = useState('');
  const [slipNumber, setSlipNumber] = useState('');
  const [startDate, setStartDate] = useState(getLocalDateStr());
  const [endDate, setEndDate] = useState(''); // Maturity
  const [rate, setRate] = useState('');
  const [principal, setPrincipal] = useState('');
  const [remarks, setRemarks] = useState('');

  // Collect/Maturity State
  const [collectItem, setCollectItem] = useState<FixedDeposit | null>(null);
  const [collectDate, setCollectDate] = useState(getLocalDateStr());
  const [finalInterest, setFinalInterest] = useState('');
  
  // Renewal State
  const [collectionAction, setCollectionAction] = useState<'withdraw' | 'renew'>('renew');
  const [renewPrincipal, setRenewPrincipal] = useState('');
  const [renewRate, setRenewRate] = useState('');
  const [renewEndDate, setRenewEndDate] = useState('');
  const [includeInterest, setIncludeInterest] = useState(false);

  // FD Rate Comparison Calculator State
  const [calcPrincipal, setCalcPrincipal] = useState('10000');
  const [calcRateA, setCalcRateA] = useState('3.85');
  const [calcMonthsA, setCalcMonthsA] = useState('6');
  const [calcRateB, setCalcRateB] = useState('4.05');
  const [calcMonthsB, setCalcMonthsB] = useState('12');

  // Calendar View State
  const [calDate, setCalDate] = useState(new Date());
  const [selectedCalDay, setSelectedCalDay] = useState<string | null>(null);

  // History State
  const [historyYear, setHistoryYear] = useState(new Date().getFullYear());

  // --- EFFECTS ---
  // Auto-calculate renewal principal if "Compound Interest" is checked
  useEffect(() => {
      if (includeInterest && collectItem && collectionAction === 'renew') {
          const base = collectItem.principal;
          const gain = parseFloat(finalInterest) || 0;
          setRenewPrincipal((base + gain).toFixed(2));
      }
  }, [includeInterest, finalInterest, collectItem, collectionAction]);

  // Helpers
  const calculateMaturity = (p: number, r: number, start: string, end: string) => {
      if (!start || !end) return 0;
      const s = new Date(start);
      const e = new Date(end);
      const diffTime = Math.abs(e.getTime() - s.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
      
      // Standard Simple Interest: P * R * T(days)/365
      const interest = (p * (r / 100) * diffDays) / 365;
      return p + interest;
  };

  const calculateProjectedInterest = (p: number, r: number, start: string, end: string) => {
      const maturity = calculateMaturity(p, r, start, end);
      return maturity - p;
  }

  const resetForm = () => {
      setBank('');
      setSlipNumber('');
      setStartDate(getLocalDateStr());
      setEndDate('');
      setRate('');
      setPrincipal('');
      setRemarks('');
      setEditingId(null);
  };

  const handleEdit = (fd: FixedDeposit) => {
      setBank(fd.bank);
      setSlipNumber(fd.slipNumber);
      setStartDate(fd.startDate);
      setEndDate(fd.endDate);
      setRate(fd.rate.toString());
      setPrincipal(fd.principal.toString());
      setRemarks(fd.remarks || '');
      setEditingId(fd.id);
      setShowAddModal(true);
  };

  const handleSave = () => {
      if (!bank || !slipNumber || !endDate || !rate || !principal) return;
      
      const payload: FixedDeposit = {
          id: editingId || Date.now().toString(),
          bank,
          slipNumber,
          startDate,
          endDate,
          rate: parseFloat(rate),
          principal: parseFloat(principal),
          remarks
      };

      if (editingId) {
          updateFixedDeposit(payload);
      } else {
          addFixedDeposit(payload);
      }
      setShowAddModal(false);
      resetForm();
  };

  const initiateCollection = (fd: FixedDeposit) => {
      setCollectItem(fd);
      const projected = calculateProjectedInterest(fd.principal, fd.rate, fd.startDate, fd.endDate);
      const today = getLocalDateStr();
      
      // Default to Renewal
      setCollectionAction('renew');
      setFinalInterest(projected.toFixed(2));
      setCollectDate(today);
      
      // Pre-fill renewal defaults
      setRenewPrincipal(fd.principal.toString()); // Default to same principal
      setRenewRate(fd.rate.toString()); // Default to same rate
      setIncludeInterest(false); // Reset toggle

      // Default End Date: Start Date (Today) + same duration as before
      const s = new Date(fd.startDate);
      const e = new Date(fd.endDate);
      const diffTime = Math.abs(e.getTime() - s.getTime());
      const newEnd = new Date(new Date(today).getTime() + diffTime);
      setRenewEndDate(newEnd.toISOString().split('T')[0]);

      setShowCollectModal(true);
  };

  const confirmCollection = () => {
      if (!collectItem || !finalInterest) return;
      
      // 1. Log the History
      const log: FDMaturityLog = {
          id: Date.now().toString(),
          date: collectDate,
          bank: collectItem.bank,
          slipNumber: collectItem.slipNumber,
          principal: collectItem.principal,
          interestEarned: parseFloat(finalInterest),
          rateSnapshot: collectItem.rate,
          year: new Date(collectDate).getFullYear()
      };

      if (collectionAction === 'withdraw') {
          // Withdraw: Log and Delete
          collectFixedDeposit(log, 'withdraw', collectItem.id);
      } else {
          // Renew: Log and Update
          const updatedFD: FixedDeposit = {
              ...collectItem,
              startDate: collectDate, // New cycle starts on collection date
              endDate: renewEndDate,
              principal: parseFloat(renewPrincipal),
              rate: parseFloat(renewRate),
              remarks: `Renewed on ${collectDate}. Prev Slip: ${collectItem.slipNumber}`
          };
          collectFixedDeposit(log, 'renew', updatedFD);
      }

      setShowCollectModal(false);
      setCollectItem(null);
  };

  const handleIncludeInterestToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
      const checked = e.target.checked;
      setIncludeInterest(checked);
      if (!checked && collectItem) {
          // Revert to original principal immediately on uncheck
          setRenewPrincipal(collectItem.principal.toString());
      }
      // If checked, the Effect will handle setting the value
  };

  const handleAddToCalendar = (fd: FixedDeposit) => {
      const maturityVal = calculateMaturity(fd.principal, fd.rate, fd.startDate, fd.endDate).toFixed(2);
      // Create ICS content (simplified)
      const eventDetails = [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          'BEGIN:VEVENT',
          `DTSTART:${fd.endDate.replace(/-/g, '')}`,
          `DTEND:${fd.endDate.replace(/-/g, '')}`,
          `SUMMARY:FD Maturity - ${fd.bank} (${fd.slipNumber})`,
          `DESCRIPTION:Your Fixed Deposit is maturing. Principal: ${fd.principal}, Rate: ${fd.rate}%. Estimated Return: ${maturityVal}. Remarks: ${fd.remarks || 'None'}`,
          'END:VEVENT',
          'END:VCALENDAR'
      ].join('\n');

      const blob = new Blob([eventDetails], { type: 'text/calendar;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `fd_maturity_${fd.slipNumber}.ics`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  const handleOpenRateCalc = () => {
      setShowPromoModal(true);
  };
  
  const handleDownloadCSV = () => {
      const target = activeView === 'history' ? 'fd_history' : 'fd';
      const csv = exportDataCSV(target);
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${target}_data.csv`;
      a.click();
  };

  // --- DATA DERIVATIONS ---
  // Active Sorted by maturity
  const sortedFDs = useMemo(() => {
      return [...data.fixedDeposits]
        .filter(fd => bankFilter === 'All' || fd.bank === bankFilter)
        .sort((a,b) => a.endDate.localeCompare(b.endDate));
  }, [data.fixedDeposits, bankFilter]);

  const bankBreakdown = useMemo(() => {
      const map: Record<string, number> = {};
      data.fixedDeposits.forEach(fd => {
          map[fd.bank] = (map[fd.bank] || 0) + fd.principal;
      });
      return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [data.fixedDeposits]);

  const totalPrincipal = data.fixedDeposits.reduce((sum, fd) => sum + fd.principal, 0);
  const totalProjectedInterest = data.fixedDeposits.reduce(
      (sum, fd) => sum + calculateProjectedInterest(fd.principal, fd.rate, fd.startDate, fd.endDate),
      0
  );

  // History Filtered by Year
  const historyLogs = useMemo(() => {
      return (data.fdMaturityLogs || [])
        .filter(l => l.year === historyYear)
        .sort((a,b) => b.date.localeCompare(a.date));
  }, [data.fdMaturityLogs, historyYear]);

  const historyTotalInterest = historyLogs.reduce((sum, l) => sum + l.interestEarned, 0);

  // Calendar Data Map
  const calendarMap = useMemo(() => {
      const map = new Map<string, FixedDeposit[]>();
      data.fixedDeposits.forEach(fd => {
          const existing = map.get(fd.endDate) || [];
          map.set(fd.endDate, [...existing, fd]);
      });
      return map;
  }, [data.fixedDeposits]);

  // Calendar Generation
  const generateCalendarDays = () => {
      const year = calDate.getFullYear();
      const month = calDate.getMonth();
      const firstDay = new Date(year, month, 1);
      const lastDay = new Date(year, month + 1, 0);
      const daysInMonth = lastDay.getDate();
      const startingDay = firstDay.getDay(); // 0 = Sun

      const days = [];
      // Empty slots
      for (let i = 0; i < startingDay; i++) {
          days.push(<div key={`empty-${i}`} className="h-10"></div>);
      }
      
      // Actual days
      for (let i = 1; i <= daysInMonth; i++) {
          const dateStr = `${year}-${(month + 1).toString().padStart(2, '0')}-${i.toString().padStart(2, '0')}`;
          const dueFDs = calendarMap.get(dateStr);
          const isSelected = selectedCalDay === dateStr;
          
          days.push(
              <div 
                key={dateStr} 
                onClick={() => setSelectedCalDay(dateStr)}
                className={`h-10 flex flex-col items-center justify-center rounded-lg cursor-pointer transition-colors relative border ${isSelected ? 'border-ios-blue bg-blue-50' : 'border-transparent hover:bg-gray-50'}`}
              >
                  <span className={`text-sm ${isSelected ? 'font-bold text-ios-blue' : 'text-gray-700'}`}>{i}</span>
                  {dueFDs && (
                      <div className="flex gap-0.5 mt-0.5">
                          {dueFDs.map((_, idx) => (
                              <div key={idx} className="w-1.5 h-1.5 rounded-full bg-red-500"></div>
                          ))}
                      </div>
                  )}
              </div>
          );
      }
      return days;
  };

  return (
    <div className="space-y-6 pb-24">
       <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Fixed Deposits</h1>
        <div className="flex gap-2">
            <button onClick={handleOpenRateCalc} className="p-2 bg-blue-100 rounded-full text-blue-600" title="FD Rate Calculator">
                <Calculator size={20} />
            </button>
            <button onClick={handleDownloadCSV} className="p-2 bg-gray-100 rounded-full text-gray-600">
                <Download size={20} />
            </button>
        </div>
      </div>

      {/* Segmented Control */}
      <div className="bg-gray-200 p-1 rounded-xl flex">
        <button onClick={() => setActiveView('active')} className={`flex-1 py-1.5 text-sm font-semibold rounded-lg transition-all ${activeView === 'active' ? 'bg-white shadow text-black' : 'text-gray-500'}`}>Active</button>
        <button onClick={() => setActiveView('calendar')} className={`flex-1 py-1.5 text-sm font-semibold rounded-lg transition-all ${activeView === 'calendar' ? 'bg-white shadow text-black' : 'text-gray-500'}`}>Calendar</button>
        <button onClick={() => setActiveView('history')} className={`flex-1 py-1.5 text-sm font-semibold rounded-lg transition-all ${activeView === 'history' ? 'bg-white shadow text-black' : 'text-gray-500'}`}>History</button>
      </div>

      {/* --- ACTIVE VIEW --- */}
      {activeView === 'active' && (
          <>
            <Card className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white">
                <p className="text-emerald-100 text-xs uppercase">Total Principal Deposited</p>
                <p className="text-3xl font-bold mt-1">{totalPrincipal.toLocaleString()}</p>
                <div className="flex justify-between items-center mt-2 text-xs text-emerald-100">
                  <span>{data.fixedDeposits.length} Active Certificates</span>
                  <span className="font-semibold text-white bg-white/15 px-2 py-0.5 rounded">
                    +{totalProjectedInterest.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})} Est. Interest
                  </span>
                </div>
            </Card>

            {bankBreakdown.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setBankFilter('All')}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border ${bankFilter === 'All' ? 'bg-ios-blue text-white border-ios-blue' : 'bg-white text-gray-600 border-gray-200'}`}
                >
                  All Banks
                </button>
                {bankBreakdown.map(([bName, bTotal]) => (
                  <button
                    key={bName}
                    type="button"
                    onClick={() => setBankFilter(bName)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap border ${bankFilter === bName ? 'bg-ios-blue text-white border-ios-blue' : 'bg-white text-gray-600 border-gray-200'}`}
                  >
                    {bName}: {bTotal.toLocaleString()}
                  </button>
                ))}
              </div>
            )}

            <div className="flex justify-between items-center px-1">
                <h3 className="font-semibold text-gray-700">Certificates</h3>
                <Button variant="ghost" onClick={() => { resetForm(); setShowAddModal(true); }} className="flex items-center gap-1 text-xs">
                    <Plus size={16}/> Add New
                </Button>
            </div>

            <div className="space-y-3">
                {sortedFDs.length === 0 && <p className="text-gray-400 text-center py-8">No active fixed deposits.</p>}
                {sortedFDs.map(fd => {
                    const maturityVal = calculateMaturity(fd.principal, fd.rate, fd.startDate, fd.endDate);
                    const daysLeft = getDaysRemaining(fd.endDate);
                    const isMatured = daysLeft <= 0;
                    const isMaturingSoon = daysLeft > 0 && daysLeft <= 14;

                    return (
                        <div key={fd.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 relative overflow-hidden">
                            {isMatured && <div className="absolute top-0 right-0 bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-bl-lg font-bold">MATURED</div>}
                            {isMaturingSoon && <div className="absolute top-0 right-0 bg-amber-500 text-white text-[10px] px-2 py-0.5 rounded-bl-lg font-bold">MATURING SOON ({daysLeft}d)</div>}
                            
                            <div className="flex justify-between items-start mb-2">
                                <div>
                                    <h4 className="font-bold text-gray-900">{fd.bank}</h4>
                                    <p className="text-xs text-gray-500">Slip: {fd.slipNumber}</p>
                                </div>
                                <div className="text-right">
                                    <p className="font-bold text-emerald-600">{fd.rate}%</p>
                                    <p className="text-xs text-gray-400">Rate</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4 text-sm mb-3">
                                <div>
                                    <p className="text-gray-400 text-xs">Principal</p>
                                    <p className="font-semibold">{fd.principal.toLocaleString()}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-gray-400 text-xs">Maturity Value</p>
                                    <p className="font-semibold text-ios-blue">{maturityVal.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
                                </div>
                            </div>

                            <div className="bg-gray-50 p-2 rounded-lg flex justify-between items-center mb-3">
                                <div className="text-xs text-gray-500">
                                    <span className="block text-[10px] uppercase">Matures On</span>
                                    <span className={`font-medium ${isMatured ? 'text-red-500' : isMaturingSoon ? 'text-amber-600' : 'text-gray-700'}`}>
                                      {fd.endDate} {!isMatured && <span className="text-[10px] text-gray-400">({daysLeft}d left)</span>}
                                    </span>
                                </div>
                                <button 
                                    onClick={() => handleAddToCalendar(fd)}
                                    className="text-xs flex items-center gap-1 bg-white border border-gray-200 px-2 py-1 rounded text-blue-600 hover:bg-blue-50"
                                >
                                    <Calendar size={12}/> Sync Calendar
                                </button>
                            </div>

                            {fd.remarks && <p className="text-xs text-gray-400 italic mb-3">"{fd.remarks}"</p>}

                            <div className="flex gap-2 pt-2 border-t border-gray-100">
                                <button onClick={() => initiateCollection(fd)} className="flex-1 py-1.5 text-xs font-medium text-green-700 bg-green-50 rounded hover:bg-green-100 flex justify-center items-center gap-1">
                                    <CheckCircle size={12}/> Collect/Renew
                                </button>
                                <button onClick={() => handleEdit(fd)} className="flex-1 py-1.5 text-xs font-medium text-gray-600 bg-gray-50 rounded hover:bg-gray-100 flex justify-center items-center gap-1">
                                    <Edit2 size={12}/> Edit
                                </button>
                                <button onClick={() => { if (window.confirm(`Delete FD "${fd.bank} (${fd.slipNumber})"?`)) deleteFixedDeposit(fd.id); }} className="flex-1 py-1.5 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-100 flex justify-center items-center gap-1">
                                    <Trash2 size={12}/> Delete
                                </button>
                            </div>
                        </div>
                    )
                })}
            </div>
          </>
      )}

      {/* --- CALENDAR VIEW --- */}
      {activeView === 'calendar' && (
          <div className="space-y-4">
              <div className="flex items-center justify-between bg-white p-3 rounded-xl shadow-sm border border-gray-100">
                  <button onClick={() => setCalDate(new Date(calDate.getFullYear(), calDate.getMonth() - 1, 1))} className="p-2 hover:bg-gray-50 rounded-full"><ChevronLeft size={20}/></button>
                  <span className="font-bold text-gray-800">{calDate.toLocaleDateString('default', { month: 'long', year: 'numeric' })}</span>
                  <button onClick={() => setCalDate(new Date(calDate.getFullYear(), calDate.getMonth() + 1, 1))} className="p-2 hover:bg-gray-50 rounded-full"><ChevronRight size={20}/></button>
              </div>

              <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
                  <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-gray-400 mb-2">
                      <div>Sun</div><div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                      {generateCalendarDays()}
                  </div>
              </div>

              {selectedCalDay && (
                  <Card title={`Due on ${selectedCalDay}`}>
                      {calendarMap.get(selectedCalDay)?.length ? (
                          <div className="space-y-2">
                              {calendarMap.get(selectedCalDay)?.map(fd => (
                                  <div key={fd.id} className="bg-blue-50 p-3 rounded-lg border border-blue-100 flex justify-between items-center">
                                      <div>
                                          <p className="font-bold text-blue-900">{fd.bank}</p>
                                          <p className="text-xs text-blue-600">Slip: {fd.slipNumber}</p>
                                      </div>
                                      <div className="text-right">
                                          <p className="font-bold text-blue-900">{fd.principal.toLocaleString()}</p>
                                          <p className="text-xs text-blue-600">Principal</p>
                                      </div>
                                  </div>
                              ))}
                          </div>
                      ) : (
                          <p className="text-center text-gray-400 text-sm py-2">No FDs maturing on this date.</p>
                      )}
                  </Card>
              )}
          </div>
      )}

      {/* --- HISTORY VIEW --- */}
      {activeView === 'history' && (
          <div className="space-y-4">
              <div className="flex justify-between items-center bg-white p-3 rounded-xl border border-gray-100 shadow-sm">
                  <h3 className="font-bold text-gray-700">Maturity Log</h3>
                  <select 
                      value={historyYear} 
                      onChange={e => setHistoryYear(parseInt(e.target.value))}
                      className="bg-gray-100 rounded-lg px-2 py-1 text-sm font-semibold focus:outline-none"
                  >
                      {(() => {
                          const currentY = new Date().getFullYear();
                          const maxY = Math.max(2050, currentY + 15);
                          const years = [];
                          for (let y = 2020; y <= maxY; y++) years.push(y);
                          return years.map(y => (
                              <option key={y} value={y}>{y}</option>
                          ));
                      })()}
                  </select>
              </div>

              <Card className="bg-indigo-600 text-white">
                  <div className="flex items-center gap-2 mb-1">
                      <TrendingUp size={16} className="text-indigo-200"/>
                      <p className="text-indigo-200 text-xs uppercase">Total Dividends {historyYear}</p>
                  </div>
                  <p className="text-3xl font-bold">MYR {historyTotalInterest.toLocaleString(undefined, {minimumFractionDigits: 2})}</p>
              </Card>

              <div className="space-y-3">
                  {historyLogs.length === 0 && <p className="text-center text-gray-400 py-4">No records for {historyYear}</p>}
                  {historyLogs.map(log => (
                      <div key={log.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex justify-between items-center">
                          <div>
                              <p className="font-bold text-gray-900">{log.bank}</p>
                              <p className="text-xs text-gray-500">{log.date} • Slip: {log.slipNumber}</p>
                              <p className="text-xs text-gray-400 mt-1">Principal: {log.principal.toLocaleString()}</p>
                          </div>
                          <div className="text-right">
                              <span className="block font-bold text-green-600 text-lg">+{log.interestEarned.toFixed(2)}</span>
                              <span className="text-[10px] bg-green-50 text-green-700 px-1.5 py-0.5 rounded">Dividend</span>
                          </div>
                      </div>
                  ))}
              </div>
          </div>
      )}

      {/* --- ADD/EDIT MODAL --- */}
      {showAddModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden max-h-[90vh] overflow-y-auto no-scrollbar">
                  <div className="p-4 border-b border-gray-100 font-bold text-center flex justify-between items-center">
                      <span>{editingId ? 'Edit' : 'Add'} Fixed Deposit</span>
                      <button onClick={() => setShowAddModal(false)}><X size={20}/></button>
                  </div>
                  <div className="p-4 space-y-3">
                      <Input label="Bank Name" value={bank} onChange={e => setBank(e.target.value)} placeholder="e.g. Maybank"/>
                      <Input label="Slip Number" value={slipNumber} onChange={e => setSlipNumber(e.target.value)} placeholder="e.g. 12345678"/>
                      <div className="grid grid-cols-2 gap-3">
                          <Input type="date" label="Start Date" value={startDate} onChange={e => setStartDate(e.target.value)}/>
                          <Input type="date" label="Maturity Date" value={endDate} onChange={e => setEndDate(e.target.value)}/>
                      </div>
                      <div>
                        <span className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Quick Tenure</span>
                        <div className="flex gap-1.5">
                          {[1, 3, 6, 9, 12].map(m => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setEndDate(addMonthsLocal(startDate, m))}
                              className="flex-1 py-1 text-xs font-semibold bg-gray-100 hover:bg-blue-50 hover:text-ios-blue rounded-md text-gray-700"
                            >
                              {m}M
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                          <Input type="number" label="Principal Amount" value={principal} onChange={e => setPrincipal(e.target.value)}/>
                          <Input type="number" label="Rate (%)" value={rate} onChange={e => setRate(e.target.value)} step="0.01"/>
                      </div>
                      <Input label="Remarks" value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Optional notes"/>
                      
                      {/* Live Calculation Preview */}
                      {principal && rate && startDate && endDate && (
                          <div className="bg-blue-50 p-3 rounded text-sm text-blue-800 text-center">
                              Estimated Maturity Value: <br/>
                              <span className="font-bold text-lg">
                                  {calculateMaturity(parseFloat(principal), parseFloat(rate), startDate, endDate).toFixed(2)}
                              </span>
                          </div>
                      )}
                  </div>
                  <div className="p-4 bg-gray-50">
                      <Button onClick={handleSave} className="w-full flex justify-center items-center gap-2">
                          <Save size={18}/> Save Certificate
                      </Button>
                  </div>
              </div>
          </div>
      )}

      {/* --- COLLECT / MATURITY MODAL --- */}
      {showCollectModal && collectItem && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden flex flex-col max-h-[90vh]">
                  <div className="p-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
                      <div className="text-center w-full">
                          <h3 className="font-bold text-gray-800">Maturity Action</h3>
                          <p className="text-xs text-gray-500">{collectItem.bank} • {collectItem.slipNumber}</p>
                      </div>
                      <button onClick={() => setShowCollectModal(false)}><X size={20} className="text-gray-400"/></button>
                  </div>
                  
                  <div className="flex border-b border-gray-100">
                      <button 
                        className={`flex-1 py-3 text-sm font-semibold flex justify-center items-center gap-2 ${collectionAction === 'renew' ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50/50' : 'text-gray-400 hover:bg-gray-50'}`}
                        onClick={() => setCollectionAction('renew')}
                      >
                          <RefreshCw size={16}/> Renew
                      </button>
                      <button 
                        className={`flex-1 py-3 text-sm font-semibold flex justify-center items-center gap-2 ${collectionAction === 'withdraw' ? 'text-red-600 border-b-2 border-red-600 bg-red-50/50' : 'text-gray-400 hover:bg-gray-50'}`}
                        onClick={() => setCollectionAction('withdraw')}
                      >
                          <LogOut size={16}/> Withdraw
                      </button>
                  </div>

                  <div className="p-4 space-y-4 overflow-y-auto">
                      {/* Common Section: Interest Earned */}
                      <div className="bg-green-50 p-3 rounded-lg border border-green-100">
                          <div className="flex justify-between items-center mb-2 border-b border-green-200 pb-2">
                              <span className="text-xs text-green-700 font-semibold uppercase">Dividend / Interest</span>
                              <span className="text-xs text-green-700 font-semibold uppercase">History Log</span>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                              <div>
                                  <label className="text-[10px] text-green-600 font-bold block mb-1">Amount Earned</label>
                                  <input 
                                    type="number" 
                                    className="w-full text-sm font-bold text-green-800 bg-white border border-green-200 rounded px-2 py-1 focus:outline-none focus:border-green-500"
                                    value={finalInterest}
                                    onChange={e => setFinalInterest(e.target.value)}
                                  />
                              </div>
                              <div>
                                  <label className="text-[10px] text-green-600 font-bold block mb-1">Date Collected</label>
                                  <input 
                                    type="date" 
                                    className="w-full text-sm font-medium text-green-800 bg-white border border-green-200 rounded px-2 py-1 focus:outline-none focus:border-green-500"
                                    value={collectDate}
                                    onChange={e => setCollectDate(e.target.value)}
                                  />
                              </div>
                          </div>
                      </div>

                      {/* Dynamic Section */}
                      {collectionAction === 'renew' ? (
                          <div className="space-y-3 animate-fadeIn">
                              <p className="text-xs text-gray-500 font-medium">New Certificate Details</p>
                              
                              <div className="space-y-1">
                                  <Input 
                                    label="New Principal" 
                                    type="number" 
                                    value={renewPrincipal} 
                                    onChange={e => {
                                        setRenewPrincipal(e.target.value);
                                        setIncludeInterest(false); // Uncheck if manually edited
                                    }}
                                    className="mb-1"
                                  />
                                  <div className="flex items-center gap-2 px-1">
                                      <input 
                                        type="checkbox" 
                                        id="addInterest" 
                                        checked={includeInterest} 
                                        onChange={handleIncludeInterestToggle}
                                        className="w-4 h-4 text-ios-blue rounded border-gray-300"
                                      />
                                      <label htmlFor="addInterest" className="text-xs text-gray-600 select-none">
                                          Compound Interest (Add {parseFloat(finalInterest || '0').toFixed(2)} to Principal)
                                      </label>
                                  </div>
                              </div>

                              <div className="grid grid-cols-2 gap-3 pt-2">
                                  <Input 
                                    label="New Rate (%)" 
                                    type="number" 
                                    value={renewRate} 
                                    onChange={e => setRenewRate(e.target.value)}
                                  />
                                  <Input 
                                    label="New Maturity Date" 
                                    type="date" 
                                    value={renewEndDate} 
                                    onChange={e => setRenewEndDate(e.target.value)}
                                  />
                              </div>
                              <div>
                                <span className="block text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Quick Renewal Tenure</span>
                                <div className="flex gap-1.5">
                                  {[1, 3, 6, 9, 12].map(m => (
                                    <button
                                      key={m}
                                      type="button"
                                      onClick={() => setRenewEndDate(addMonthsLocal(collectDate, m))}
                                      className="flex-1 py-1 text-xs font-semibold bg-gray-100 hover:bg-blue-50 hover:text-ios-blue rounded-md text-gray-700"
                                    >
                                      {m}M
                                    </button>
                                  ))}
                                </div>
                              </div>
                              
                              <div className="bg-blue-50 p-2 rounded text-xs text-blue-700 flex items-start gap-2">
                                  <Calendar size={14} className="mt-0.5 flex-shrink-0"/>
                                  <span>
                                      New Cycle: {collectDate} to {renewEndDate || '...'} <br/>
                                      Projected Return: {renewPrincipal && renewRate && renewEndDate ? calculateMaturity(parseFloat(renewPrincipal), parseFloat(renewRate), collectDate, renewEndDate).toFixed(2) : '-'}
                                  </span>
                              </div>
                          </div>
                      ) : (
                          <div className="space-y-4 py-4 animate-fadeIn text-center">
                              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto text-red-500">
                                  <LogOut size={32}/>
                              </div>
                              <div>
                                  <h4 className="font-bold text-gray-800">Close Account</h4>
                                  <p className="text-sm text-gray-500 mt-1">
                                      This will remove the certificate from your active list. <br/>
                                      The interest earned ({finalInterest}) will be saved to history.
                                  </p>
                              </div>
                          </div>
                      )}
                  </div>

                  <div className="p-4 bg-gray-50 border-t border-gray-100">
                      <Button 
                        className={`w-full flex justify-center items-center gap-2 ${collectionAction === 'withdraw' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`} 
                        onClick={confirmCollection}
                      >
                          {collectionAction === 'withdraw' ? <><LogOut size={18}/> Confirm Withdrawal</> : <><RefreshCw size={18}/> Confirm Renewal</>}
                      </Button>
                  </div>
              </div>
          </div>
      )}

      {/* --- FD RATE COMPARISON CALCULATOR MODAL --- */}
      {showPromoModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden flex flex-col">
                  <div className="p-4 border-b border-gray-100 font-bold flex justify-between items-center bg-gray-50">
                      <span className="flex items-center gap-2"><Calculator size={16} className="text-ios-blue"/> FD Rate Comparator</span>
                      <button onClick={() => setShowPromoModal(false)}><X size={20}/></button>
                  </div>
                  <div className="p-4 space-y-4">
                      <Input label="Principal (MYR)" type="number" value={calcPrincipal} onChange={e => setCalcPrincipal(e.target.value)} />
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-blue-50/60 p-3 rounded-xl border border-blue-100 space-y-2">
                          <span className="text-xs font-bold text-blue-800 block">Option A</span>
                          <Input label="Rate (%)" type="number" step="0.01" value={calcRateA} onChange={e => setCalcRateA(e.target.value)} className="bg-white mb-1" />
                          <Input label="Months" type="number" value={calcMonthsA} onChange={e => setCalcMonthsA(e.target.value)} className="bg-white mb-1" />
                          <div className="pt-1 border-t border-blue-100 text-xs">
                            <span className="text-gray-500 block">Interest:</span>
                            <span className="font-bold text-blue-700 text-sm">
                              MYR {((parseFloat(calcPrincipal)||0) * ((parseFloat(calcRateA)||0)/100) * ((parseFloat(calcMonthsA)||0)/12)).toFixed(2)}
                            </span>
                          </div>
                        </div>
                        <div className="bg-emerald-50/60 p-3 rounded-xl border border-emerald-100 space-y-2">
                          <span className="text-xs font-bold text-emerald-800 block">Option B</span>
                          <Input label="Rate (%)" type="number" step="0.01" value={calcRateB} onChange={e => setCalcRateB(e.target.value)} className="bg-white mb-1" />
                          <Input label="Months" type="number" value={calcMonthsB} onChange={e => setCalcMonthsB(e.target.value)} className="bg-white mb-1" />
                          <div className="pt-1 border-t border-emerald-100 text-xs">
                            <span className="text-gray-500 block">Interest:</span>
                            <span className="font-bold text-emerald-700 text-sm">
                              MYR {((parseFloat(calcPrincipal)||0) * ((parseFloat(calcRateB)||0)/100) * ((parseFloat(calcMonthsB)||0)/12)).toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};
