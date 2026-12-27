// The download buttons: one CSV per kind of data, Excel, and the full backup.
import { waitOn } from '../components/loading.js';
import { accountsToCsv, budgetsToCsv, categoriesToCsv, entriesToCsv, recurringToCsv } from './csv.js';
import { downloadWorkbook } from './excel.js';
import { buildFullBackup, downloadTextFile } from './full-backup.js';
import { toast } from '../components/toast.js';
import { state } from '../state.js';
import { $, todayISO } from '../utils/format.js';

export function setupExportButtons() {
  if($('btn-export-my-csv')){
    $('btn-export-my-csv').addEventListener('click', ()=>{
      if(!state.entries.length){ toast('No entries to export yet', true); return; }
      const stamp = todayISO();
      downloadTextFile(`transactions-${stamp}.csv`, entriesToCsv(state.entries));
      toast('CSV downloaded');
    });
  }
  if($('btn-export-categories-csv')){
    $('btn-export-categories-csv').addEventListener('click', ()=>{
      if(!state.EXPENSE_CATS.length && !state.INCOME_CATS.length){ toast('No categories to export yet', true); return; }
      downloadTextFile(`categories-${todayISO()}.csv`, categoriesToCsv());
      toast('CSV downloaded');
    });
  }
  if($('btn-export-accounts-csv')){
    $('btn-export-accounts-csv').addEventListener('click', ()=>{
      if(!state.accounts.length){ toast('No accounts to export yet', true); return; }
      downloadTextFile(`accounts-${todayISO()}.csv`, accountsToCsv());
      toast('CSV downloaded');
    });
  }
  if($('btn-export-budgets-csv')){
    $('btn-export-budgets-csv').addEventListener('click', ()=>{
      if(!state.budgets.categories.length && !state.budgets.overallUSD && !state.budgets.overallLBP){ toast('No budgets to export yet', true); return; }
      downloadTextFile(`budgets-${todayISO()}.csv`, budgetsToCsv());
      toast('CSV downloaded');
    });
  }
  if($('btn-export-recurring-csv')){
    $('btn-export-recurring-csv').addEventListener('click', ()=>{
      if(!state.recurring.length){ toast('No recurring rules to export yet', true); return; }
      downloadTextFile(`recurring-${todayISO()}.csv`, recurringToCsv());
      toast('CSV downloaded');
    });
  }
  if($('btn-export-excel')){
    $('btn-export-excel').addEventListener('click', async (ev)=>{
      const done = waitOn(ev.currentTarget);
      try{
        await downloadWorkbook(`tda-accounting-backup-${todayISO()}.xlsx`);
        toast('Excel file downloaded');
      }catch(e){
        toast('Could not build the Excel file — try the CSV exports instead', true);
      }
      done();
    });
  }
  if($('btn-export-full-backup')){
    $('btn-export-full-backup').addEventListener('click', ()=>{
      downloadTextFile(`tda-accounting-full-backup-${todayISO()}.json`, JSON.stringify(buildFullBackup(), null, 2), 'application/json;charset=utf-8;');
      toast('Backup downloaded');
    });
  }
}
