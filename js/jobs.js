let jobs = [];

async function loadJobs(){
  try{
    const response = await fetch("/api/jobs");
    jobs = await response.json();
    displayJobs(jobs);
  }catch(e){
    console.error("Unable to load jobs", e);
    jobsList.innerHTML = "<p>Unable to load job listings.</p>";
  }
}

function displayJobs(list){
  jobsList.innerHTML = "";
  list.forEach(j => {
    jobsList.innerHTML += `
      <div class='card'>
        <h3>${j.title}</h3>
        <p>${j.location}</p>
        <p>${j.description || "No description available."}</p>
        <button type='button' class='btn btn-outline' onclick='applyJob(${j.id})'>Apply</button>
      </div>`;
  });
}

function filterJobs(){
  const s = searchInput.value.toLowerCase();
  const l = locationFilter.value;
  const f = jobs.filter(j => j.title.toLowerCase().includes(s) && (l === "" || j.location === l));
  displayJobs(f);
}

async function applyJob(id){
  const token = localStorage.getItem("skillbridge_token");
  if(!token){
    return alert("Please log in to apply for a job.");
  }
  try{
    const response = await fetch("/api/apply", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify({ job_id: id })
    });
    const data = await response.json();
    if(!response.ok){
      return alert(data.error || "Application failed.");
    }
    alert("Application submitted successfully.");
  }catch(e){
    console.error(e);
    alert("Unable to submit application.");
  }
}

loadJobs();
