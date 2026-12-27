const form=document.querySelector("form"), error=document.getElementById("error");
form.noValidate=true;
form.onsubmit=async e=>{
  e.preventDefault();
  const field=document.querySelector("input");
  field.blur();
  error.textContent="Открываем Home Assistant…";
  try{
    const res=await fetch("/login",{method:"POST",body:field.value});
    if(!res.ok)error.textContent="Введите локальный IP или полный адрес HTTPS без пути и пароля.";
  }catch{error.textContent="Повторите вход."}
};
