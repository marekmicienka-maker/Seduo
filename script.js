document.getElementById('contact-form').addEventListener('submit', function (e) {
  e.preventDefault();

  const form = e.target;
  const success = document.getElementById('form-success');

  form.style.display = 'none';
  success.classList.remove('hidden');

  setTimeout(() => {
    form.reset();
    form.style.display = 'flex';
    success.classList.add('hidden');
  }, 4000);
});
