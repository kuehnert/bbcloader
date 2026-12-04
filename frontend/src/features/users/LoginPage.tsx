import MyInput from 'components/MyInput';
import { Form, Formik } from 'formik';
import history from 'myhistory';
import { Button } from 'primereact/button';
import { Card } from 'primereact/card';
import { InputText } from 'primereact/inputtext';
import React from 'react';
import { useDispatch } from 'react-redux';
import { login, LoginValues } from './userSlice';

const LoginPage: React.FC = () => {
  const [failed, setFailed] = React.useState(false);
  const dispatch = useDispatch<any>();

  const handleSubmit = async (values: LoginValues) => {
    const success = await dispatch(login(values));
    setFailed(!success);
    if (success) {
      history.push('/');
    }
  };

  return (
    <div className='p-grid'>
      <div className='p-col'></div>
      <div className='p-col'>
        <Card title='Login'>
          {failed && <p>Login fehlgeschlagen.</p>}
          <Formik
            onSubmit={handleSubmit}
            initialValues={{ email: '', password: '' }}>
            {({ touched }) => (
              <Form>
                <MyInput name="email" label="E-Mail" as={InputText} />
                <MyInput name="password" label="Password" type="password" as={InputText} />

                <div className=''>
                  <Button
                    type='submit'
                    className='classes.submit'
                    disabled={!touched}>
                    Signin
                  </Button>
                </div>
              </Form>
            )}
          </Formik>
        </Card>
      </div>
      <div className='p-col'></div>
    </div>
  );
};

export default LoginPage;
