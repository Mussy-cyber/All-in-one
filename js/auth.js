async function registerUser(){
  const firstNameValue = first_name.value.trim();
  const surnameValue = surname.value.trim();
  const otherNamesValue = other_names.value.trim();
  const emailValue = email.value.trim();
  const phoneCodeValue = phone_country_code.value;
  const phoneValue = phone.value.trim();
  const locationValue = location.value.trim();
  const genderValue = gender.value;
  const dobValue = date_of_birth.value;
  const professionValue = profession.value.trim();
  const purposes = [];
  if (purpose_build_skills.checked) purposes.push(purpose_build_skills.value);
  if (purpose_find_jobs.checked) purposes.push(purpose_find_jobs.value);
  if (purpose_freelance.checked) purposes.push(purpose_freelance.value);
  if (purpose_learn.checked) purposes.push(purpose_learn.value);
  const purposeValue = purposes.join(', ');
  const referralValue = referral_source.value;
  const passwordValue = password.value;
  if(!firstNameValue || !surnameValue || !emailValue || !phoneValue || !phoneCodeValue || !locationValue || !genderValue || !dobValue || !professionValue || !purposeValue || !referralValue || !passwordValue){
    return alert("All fields are required.");
  }

  const fullPhoneValue = `${phoneCodeValue}${phoneValue}`;
  const response = await fetch("/api/register", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ first_name: firstNameValue, surname: surnameValue, other_names: otherNamesValue, email: emailValue, phone: fullPhoneValue, location: locationValue, gender: genderValue, date_of_birth: dobValue, profession: professionValue, purpose: purposeValue, referral_source: referralValue, password: passwordValue })
  });
  const data = await response.json();
  if(!response.ok){
    return alert(data.error || "Registration failed.");
  }

  localStorage.setItem("skillbridge_token", data.token);
  await saveInteraction("register", { email: emailValue });
  window.location.href = "dashboard.html";
}

function updatePhonePlaceholder(){
  const selectedCode = phone_country_code.value;
  phone.placeholder = selectedCode ? `e.g. ${selectedCode} 201234567` : "e.g. 201234567";
}

async function loginUser(){
  const emailValue = email.value.trim();
  const passwordValue = password.value;
  if(!emailValue || !passwordValue){
    return alert("Email and password are required.");
  }

  const response = await fetch("/api/login", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ email: emailValue, password: passwordValue })
  });
  const data = await response.json();
  if(!response.ok){
    return alert(data.error || "Login failed.");
  }

  localStorage.setItem("skillbridge_token", data.token);
  await saveInteraction("login", { email: emailValue });
  window.location.href = "dashboard.html";
}

async function saveInteraction(type, details){
  const token = localStorage.getItem("skillbridge_token");
  if(!token) return;
  try{
    await fetch("/api/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify({ type, details })
    });
  }catch(e){
    console.warn("Could not save interaction", e);
  }
}
