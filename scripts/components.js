'use strict';

// Site lock check (admin-controlled). When locked, show connectivity issue.
(function () {
  try {
    var p = window.location.pathname || '';
    if (p === '/admin' || p.indexOf('/admin/') === 0) return;
    fetch('/api/site-status?public=1', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.locked) return;
        var html = ''
          + '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">'
          + '<meta name="viewport" content="width=device-width, initial-scale=1">'
          + '<title>Connection Problem</title>'
          + '<style>'
          + 'body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;background:#fff;color:#202124;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px}'
          + '.box{max-width:560px;width:100%}'
          + '.icon{font-size:52px;line-height:1;margin-bottom:18px;color:#5f6368}'
          + 'h1{margin:0 0 12px;font-size:24px;font-weight:500;color:#202124}'
          + 'p{margin:0 0 10px;color:#5f6368;font-size:15px;line-height:1.6}'
          + '.code{margin-top:22px;color:#70757a;font-size:13px}'
          + '.btn{margin-top:24px;display:inline-block;padding:10px 16px;border:1px solid #dadce0;border-radius:6px;background:#f8f9fa;color:#3c4043;font-size:14px;cursor:pointer}'
          + '</style></head><body>'
          + '<div class="box">'
          + '<div class="icon">&#9888;</div>'
          + '<h1>No internet</h1>'
          + '<p>Try:</p>'
          + '<p>• Checking the network cables, modem, and router<br>• Reconnecting to Wi-Fi<br>• <span style="color:#1a73e8">Running Windows Network Diagnostics</span></p>'
          + '<div class="code">ERR_INTERNET_DISCONNECTED</div>'
          + '<button class="btn" onclick="location.reload()">Reload</button>'
          + '</div></body></html>';
        document.open();
        document.write(html);
        document.close();
      })
      .catch(function () { /* fail open */ });
  } catch (e) { /* fail open */ }
})();

// TreasuryDierct Setup Scripts


// Focus outline hiding for mouse users
(function () {
  window.addEventListener('mousedown', function (event) {
    document.body.setAttribute('data-mouse-active', '');
  });

  window.addEventListener('keydown', function (event) {
    document.body.removeAttribute('data-mouse-active');
  });
})();


// Tooltips

$(function() {
  $('[data-toggle="tooltip"]').tooltip();
});


// Forms

(function() {
  window.addEventListener('load', function() {
    var forms = document.getElementsByClassName('needs-validation');
    var validation = Array.prototype.filter.call(forms, function(form) {
      form.addEventListener('submit', function(event) {
        if (form.checkValidity() === false) {
          event.preventDefault();
          event.stopPropagation();
        }
        form.classList.add('was-validated');
      }, false);
    });
  }, false);
})();


// Interest Calculator

(function() {
  window.addEventListener('load', function() {
    var forms = document.getElementsByClassName('interest-calculator');
    var validation = Array.prototype.filter.call(forms, function(form) {
      var initialInvestmentAmount = form.querySelector('[name="initial-investment-amount"]');
      var expectedInterestRate = form.querySelector('[name="expected-interest-rate"]');
      var periodicInvestment = form.querySelector('[name="periodic-investment"]');
      var howOften = form.querySelector('[name="how-often"]');
      var yearsInvested = form.querySelector('[name="years-invested"]');
      var yourFederalTaxRate = form.querySelector('[name="your-federal-tax-rate"]');
      var preTax = form.querySelector('.pre-tax');
      var postTax = form.querySelector('.post-tax');
      function calculateResult(withoutTaxes) {
        var netRateOfReturn = parseFloat(expectedInterestRate.value)*(withoutTaxes?1:1-parseInt(yourFederalTaxRate.value)/100);
        var rateOfReturnPerCycle = netRateOfReturn/12;
        var compoundIterations = 12*parseInt(yearsInvested.value);
        var initialGrowth = parseFloat(initialInvestmentAmount.value)*Math.pow(1+rateOfReturnPerCycle,compoundIterations);
        var periodicGrowth = parseFloat(periodicInvestment.value)*(parseFloat(howOften.value)/12)*(Math.pow(1+rateOfReturnPerCycle,compoundIterations)-1)/rateOfReturnPerCycle;
        return (Math.round((initialGrowth+periodicGrowth)*100)/100).toLocaleString('en-US', {style: 'currency', currency: 'USD'});
      }
      form.addEventListener('submit', function(event) {
        event.preventDefault();
        event.stopPropagation();
        if (form.checkValidity() !== false) {
          form.classList.add('was-validated');
          preTax.innerText = calculateResult(true);
          postTax.innerText = calculateResult();
        }
      }, false);
      preTax.innerText = calculateResult(true);
      postTax.innerText = calculateResult();
    });
  }, false);
})();


// Log In â€” account-number authentication has been replaced with email/password.
// The homepage login box no longer requires or displays an account number for access.

