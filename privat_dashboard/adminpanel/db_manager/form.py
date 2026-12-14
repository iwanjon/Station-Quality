import bcrypt
from django import forms

from .models import Users


class UsersAdminForm(forms.ModelForm):
    email = forms.EmailField(max_length=100)
    password_hash = forms.CharField(label='Password', strip=False, widget=forms.PasswordInput)

    class Meta:
        model = Users
        fields = '__all__'

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if not self.instance._state.adding:
            self.initial.pop('password_hash', None)
            self.fields['password_hash'].required = False
            self.fields['password_hash'].help_text = 'Leave blank to keep the current password.'

    def clean_password_hash(self):
        password = self.cleaned_data['password_hash']
        if not password:
            return self.instance.password_hash
        if len(password) < 4:
            raise forms.ValidationError('Password must be at least 4 characters long.')
        encoded = password.encode('utf-8')
        if len(encoded) > 72:
            raise forms.ValidationError('Password must be at most 72 bytes in UTF-8.')
        return bcrypt.hashpw(encoded, bcrypt.gensalt(rounds=10)).decode('utf-8')
