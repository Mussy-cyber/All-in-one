let userProfile = null;

async function toggleDarkMode(){
  document.body.classList.toggle("dark");
  const isDark = document.body.classList.contains("dark");
  localStorage.setItem("dark", isDark ? "true" : "false");

  const token = localStorage.getItem("skillbridge_token");
  if(token){
    try{
      await fetch("/api/theme", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify({ theme: isDark ? "dark" : "light" })
      });
      await saveInteraction("theme", { theme: isDark ? "dark" : "light" });
    }catch(e){
      console.warn("Unable to save theme preference", e);
    }
  }
}

window.onload = async function(){

  if(localStorage.getItem("dark")==="true"){
    document.body.classList.add("dark");
  }
  const token = localStorage.getItem("skillbridge_token");
  if(token){
    try{
      const response = await fetch("/api/me", {
        headers: { "Authorization": "Bearer " + token }
      });
      if(response.ok){
        const profile = await response.json();
        userProfile = profile;
        if(profile.theme === "dark"){
          document.body.classList.add("dark");
          localStorage.setItem("dark", "true");
        } else {
          document.body.classList.remove("dark");
          localStorage.setItem("dark", "false");
        }
      }
    }catch(e){
      console.warn("Unable to sync theme preference", e);
    }
  }
  if(token){
    if (document.getElementById("interviewCodeDisplay")) {
      await loadInterviewPage();
    } else {
      await loadDashboardData();
      if(userProfile && userProfile.admin){
        document.getElementById("adminPanel").style.display = "block";
        const badge = document.getElementById("adminBadge");
        const notice = document.getElementById("adminNotice");
        if(badge) badge.style.display = "inline-flex";
        if(notice) notice.style.display = "block";
        await loadAdminData();
      }
    }
  }
};

async function loadDashboardData(){
  await loadCVMetadata();
  await loadInteractions();
}

async function loadCVMetadata(){
  const token = localStorage.getItem("skillbridge_token");
  if(!token) return;
  try{
    const response = await fetch("/api/cv", {
      headers: { "Authorization": "Bearer " + token }
    });
    if(!response.ok) return;
    const data = await response.json();
    const metadata = document.getElementById("cvMetadata");
    if(data && data.filename){
      metadata.innerHTML = `<p><strong>Last uploaded CV:</strong> ${data.filename}</p><p><strong>Uploaded:</strong> ${new Date(data.uploaded_at).toLocaleString()}</p>`;
    } else {
      metadata.innerHTML = `<p>No CV uploaded yet.</p>`;
    }
  }catch(e){
    console.warn("Unable to load CV metadata", e);
  }
}

async function loadInterviewPage(){
  const token = localStorage.getItem("skillbridge_token");
  if(!token) {
    document.getElementById("interviewCodeDisplay").innerHTML = `<p>Please log in to see your interview details.</p>`;
    return;
  }
  try{
    const response = await fetch("/api/interview-code", {
      headers: { "Authorization": "Bearer " + token }
    });
    if(!response.ok){
      document.getElementById("interviewCodeDisplay").innerHTML = `<p>Unable to load interview details.</p>`;
      return;
    }
    const data = await response.json();
    const display = document.getElementById("interviewCodeDisplay");
    if(data && data.interview_code){
      display.innerHTML = `
        <p><strong>Your interview number:</strong></p>
        <p class="dash-highlight">${data.interview_code}</p>
        <p>An email has been sent to your account if mail delivery is configured.</p>
        <p>Please keep this number for your interview process.</p>
      `;
    } else {
      display.innerHTML = `<p>No interview number has been assigned yet. Return to the dashboard and click Save and next after uploading your CV.</p>`;
    }
  }catch(e){
    console.warn("Unable to load interview details", e);
    document.getElementById("interviewCodeDisplay").innerHTML = `<p>Unable to load interview details.</p>`;
  }
}

async function saveAndNext(){
  const token = localStorage.getItem("skillbridge_token");
  if(!token){
    return alert("Please log in before continuing.");
  }

  try{
    const cvResponse = await fetch("/api/cv", {
      headers: { "Authorization": "Bearer " + token }
    });
    if(!cvResponse.ok){
      return alert("Unable to verify your CV. Please upload a CV first.");
    }
    const cvData = await cvResponse.json();
    if(!cvData || !cvData.filename){
      return alert("Please upload your CV before continuing.");
    }

    const response = await fetch("/api/assign-interview-code", {
      method: "POST",
      headers: { "Authorization": "Bearer " + token }
    });
    const data = await response.json();
    if(!response.ok){
      return alert(data.error || "Unable to assign interview number.");
    }

    const statusEl = document.getElementById("status");
    statusEl.innerText = "Interview number assigned. Redirecting...";
    await saveInteraction("interview_assigned", { interview_code: data.interview_code, email_sent: data.email_sent });
    setTimeout(() => {
      window.location.href = "interview.html";
    }, 400);
  }catch(e){
    console.error(e);
    alert("Unable to continue. Please try again.");
  }
}

async function loadInteractions(){
  const token = localStorage.getItem("skillbridge_token");
  if(!token) return;
  try{
    const response = await fetch("/api/interactions", {
      headers: { "Authorization": "Bearer " + token }
    });
    if(!response.ok) return;
    const items = await response.json();
    const list = document.getElementById("interactionHistory");
    if(!items || items.length === 0){
      list.innerHTML = `<p>No recent interactions saved yet.</p>`;
      return;
    }
    list.innerHTML = items.map(item => {
      const details = item.details && Object.keys(item.details).length ? ` - ${JSON.stringify(item.details)}` : "";
      return `<div class='dash-history-item'><strong>${item.type}</strong>${details}<span>${new Date(item.created_at).toLocaleString()}</span></div>`;
    }).join("");
  }catch(e){
    console.warn("Unable to load interactions", e);
  }
}

async function uploadCV(){
  const file = cvFile.files[0];
  if(!file){
    alert("Select file");
    return;
  }
  const reader = new FileReader();
  reader.onload = async function(){
    const token = localStorage.getItem("skillbridge_token");
    if(!token){
      return alert("Please log in before uploading your CV.");
    }
    try{
      const response = await fetch("/api/upload-cv", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify({ filename: file.name, content: reader.result })
      });
      const data = await response.json();
      if(!response.ok){
        return alert(data.error || "Upload failed.");
      }
      status.innerText = "Uploaded";
      await saveInteraction("upload_cv", { filename: file.name });
      await loadCVMetadata();
    }catch(e){
      console.error(e);
      alert("Upload failed.");
    }
  };
  reader.readAsDataURL(file);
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
    await loadInteractions();
  }catch(e){
    console.warn("Could not save interaction", e);
  }
}

async function loadAdminData(){
  await loadAdminCVs();
  await loadAdminInterviews();
}

async function createJob(){
  const title = document.getElementById("adminJobTitle").value.trim();
  const location = document.getElementById("adminJobLocation").value.trim();
  const description = document.getElementById("adminJobDescription").value.trim();
  if(!title || !location){
    return alert("Job title and location are required.");
  }
  const token = localStorage.getItem("skillbridge_token");
  try{
    const response = await fetch("/api/admin/jobs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify({ title, location, description })
    });
    const data = await response.json();
    if(!response.ok){
      return alert(data.error || "Unable to create job.");
    }
    alert("Job added successfully.");
    document.getElementById("adminJobTitle").value = "";
    document.getElementById("adminJobLocation").value = "";
    document.getElementById("adminJobDescription").value = "";
    if (typeof loadJobs === "function") {
      await loadJobs();
    }
  }catch(e){
    console.error(e);
    alert("Unable to create job.");
  }
}

async function loadAdminCVs(){
  const token = localStorage.getItem("skillbridge_token");
  if(!token) return;
  try{
    const response = await fetch("/api/admin/cvs", {
      headers: { "Authorization": "Bearer " + token }
    });
    if(!response.ok){
      return;
    }
    const cvs = await response.json();
    const list = document.getElementById("adminCVList");
    if(!cvs || cvs.length === 0){
      list.innerHTML = "<p>No uploaded CVs available.</p>";
      return;
    }
    list.innerHTML = cvs.map(cv => `
      <div class='dash-history-item'>
        <strong>${cv.filename}</strong> by ${cv.name || cv.email}<br>
        Status: ${cv.status}<br>
        Uploaded: ${new Date(cv.uploaded_at).toLocaleString()}<br>
        <button type='button' class='btn btn-outline btn-small' onclick='acceptCV(${cv.id})'>Accept CV</button>
      </div>
    `).join("");
  }catch(e){
    console.warn("Unable to load admin CVs", e);
  }
}

async function acceptCV(id){
  const token = localStorage.getItem("skillbridge_token");
  if(!token) return;
  try{
    const response = await fetch(`/api/admin/cvs/${id}/accept`, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token }
    });
    const data = await response.json();
    if(!response.ok){
      return alert(data.error || "Unable to accept CV.");
    }
    alert("CV accepted.");
    await loadAdminCVs();
  }catch(e){
    console.error(e);
    alert("Unable to accept CV.");
  }
}

async function scheduleInterview(){
  const userId = document.getElementById("adminInterviewUser").value.trim();
  const jobId = document.getElementById("adminInterviewJob").value.trim();
  const scheduledAt = document.getElementById("adminInterviewTime").value;
  const notes = document.getElementById("adminInterviewNotes").value.trim();
  if(!userId || !jobId || !scheduledAt){
    return alert("User ID, job ID, and date/time are required.");
  }
  const token = localStorage.getItem("skillbridge_token");
  try{
    const response = await fetch("/api/admin/interviews", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify({ user_id: Number(userId), job_id: Number(jobId), scheduled_at: scheduledAt, notes })
    });
    const data = await response.json();
    if(!response.ok){
      return alert(data.error || "Unable to schedule interview.");
    }
    alert("Interview scheduled.");
    document.getElementById("adminInterviewUser").value = "";
    document.getElementById("adminInterviewJob").value = "";
    document.getElementById("adminInterviewTime").value = "";
    document.getElementById("adminInterviewNotes").value = "";
    await loadAdminInterviews();
  }catch(e){
    console.error(e);
    alert("Unable to schedule interview.");
  }
}

async function loadAdminInterviews(){
  const token = localStorage.getItem("skillbridge_token");
  if(!token) return;
  try{
    const response = await fetch("/api/admin/interviews", {
      headers: { "Authorization": "Bearer " + token }
    });
    if(!response.ok){
      return;
    }
    const interviews = await response.json();
    const list = document.getElementById("adminInterviewList");
    if(!interviews || interviews.length === 0){
      list.innerHTML = "<p>No interviews scheduled yet.</p>";
      return;
    }
    list.innerHTML = interviews.map(item => `
      <div class='dash-history-item'>
        <strong>User:</strong> ${item.name || item.email} <br>
        <strong>Job:</strong> ${item.job_title} <br>
        <strong>When:</strong> ${new Date(item.scheduled_at).toLocaleString()} <br>
        <strong>Status:</strong> ${item.status} <br>
        <strong>Notes:</strong> ${item.notes || 'None'}
      </div>
    `).join("");
  }catch(e){
    console.warn("Unable to load admin interviews", e);
  }
}