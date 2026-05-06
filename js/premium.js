(function () {
  var bankPanel = document.getElementById("bank-details-panel");
  var cardPanel = document.getElementById("card-details-panel");
  var continueBtn = document.getElementById("pay-continue");
  var status = document.getElementById("payment-status");

  function selectedMethod() {
    var r = document.querySelector('input[name="payment_method"]:checked');
    return r ? r.value : null;
  }

  function syncPanels() {
    var method = selectedMethod();
    if (cardPanel) cardPanel.hidden = method !== "card";
    if (bankPanel) bankPanel.hidden = method !== "bank";
  }

  document.querySelectorAll('input[name="payment_method"]').forEach(function (radio) {
    radio.addEventListener("change", syncPanels);
  });

  syncPanels();

  function showStatus(message, isError) {
    if (!status) return;
    status.textContent = message;
    status.hidden = false;
    status.style.color = isError ? "#dc2626" : "#15803d";
  }

  async function savePaymentMethod() {
    var method = selectedMethod();
    var token = localStorage.getItem("skillbridge_token");
    if (!token) {
      return showStatus("Please log in before saving payment details.", true);
    }

    var body = { method: method, details: {} };
    if (method === "card") {
      var cardholder = document.getElementById("cardName").value.trim();
      var number = document.getElementById("cardNumber").value.replace(/\D/g, "");
      var expiry = document.getElementById("cardExpiry").value.trim();
      var cvc = document.getElementById("cardCvc").value.trim();
      if (!cardholder || !number || !expiry || !cvc) {
        return showStatus("Please fill in all card fields.", true);
      }
      body.provider = "card";
      body.details = {
        cardholder: cardholder,
        last4: number.slice(-4),
        masked_number: "**** **** **** " + number.slice(-4),
        expiry: expiry
      };
    } else if (method === "bank") {
      var accountName = document.getElementById("bankAccountName").value.trim();
      var bankName = document.getElementById("bankName").value.trim();
      var accountNumber = document.getElementById("bankAccountNumber").value.replace(/\D/g, "");
      var routing = document.getElementById("bankRouting").value.trim();
      var reference = document.getElementById("bankReference").value.trim();
      if (!accountName || !bankName || !accountNumber || !routing || !reference) {
        return showStatus("Please fill in all bank details.", true);
      }
      body.provider = "bank";
      body.details = {
        account_name: accountName,
        bank_name: bankName,
        masked_account: "****" + accountNumber.slice(-4),
        routing_number: routing,
        reference: reference
      };
    } else {
      return showStatus("Select card or bank payment.", true);
    }

    try {
      var response = await fetch("/api/payment-methods", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify(body)
      });
      var data = await response.json();
      if (!response.ok) {
        return showStatus(data.error || "Unable to save payment details.", true);
      }
      showStatus("Payment details saved for future premium payments.", false);
      await fetch("/api/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify({ type: "premium_payment_method", details: data })
      });
    } catch (e) {
      console.error(e);
      showStatus("Unable to save payment details.", true);
    }
  }

  if (continueBtn) {
    continueBtn.addEventListener("click", savePaymentMethod);
  }
})();
